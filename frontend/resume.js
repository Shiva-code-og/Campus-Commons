// Reads a resume in the browser and turns it into profile answers. Nothing is uploaded.
// readResume(file) gets the text out of a PDF, .docx or .txt file; parseResume(text, links) finds the details.
// It works from common headings and patterns, so it can miss things: the student always reviews the form before saving.

const maxSize = 8 * 1024 * 1024

export async function readResume(file) {
  if (file.size > maxSize) throw new Error('Choose a resume under 8 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const signature = String.fromCharCode(...bytes.subarray(0, 4))
  let content
  try {
    if (signature === '%PDF') content = await pdfText(bytes)
    else if (signature === 'PK\x03\x04') content = await docxText(bytes)
    else if (/\.txt$/i.test(file.name)) content = { text: new TextDecoder().decode(bytes), links: [] }
  } catch (error) {
    throw new Error(error?.name === 'PasswordException' ? 'This PDF has a password. Save a copy without one and try again.' : 'We could not read this file. Try saving it as a PDF again.')
  }
  if (!content) throw new Error('Choose a PDF, Word (.docx) or text file.')
  if (content.text.replace(/\s/g, '').length < 40) throw new Error('This resume looks like a picture, so there is no text to read. Try a PDF exported from Word or Google Docs.')
  return parseResume(content.text, content.links)
}

async function pdfText(bytes) {
  const pdf = await import('/vendor/pdf.js')
  pdf.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.js'
  const task = pdf.getDocument({ data: bytes })
  try {
    const document = await task.promise
    const pages = [], links = []
    for (let number = 1; number <= Math.min(document.numPages, 6); number++) {
      const page = await document.getPage(number)
      let text = '', last = null
      for (const item of (await page.getTextContent()).items) {
        if (typeof item.str !== 'string') continue
        const y = item.transform[5]
        if (last !== null && Math.abs(y - last) > 2 && !text.endsWith('\n')) text += '\n'
        text += item.str + (item.hasEOL ? '\n' : '')
        if (item.str.trim()) last = y
      }
      pages.push(text)
      for (const note of await page.getAnnotations()) if (note.url) links.push(note.url)
    }
    return { text: pages.join('\n'), links }
  } finally { task.destroy() }
}

// A .docx file is a zip. Read its directory, then unpack only the document text and its links.
export async function docxText(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('Not a zip file')
  const parts = {}
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true)
    const nameLength = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength))
    if (['word/document.xml', 'word/_rels/document.xml.rels'].includes(name)) {
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
      const packed = new Blob([bytes.subarray(from, from + size)])
      parts[name] = await (method === 0 ? packed.text() : new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text())
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  if (!parts['word/document.xml']) throw new Error('Not a Word document')
  const decode = text => text.replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[name])
  const text = decode(parts['word/document.xml'].replace(/<w:tab\/>/g, '   ').replace(/<w:br[^>]*>|<\/w:p>/g, '\n').replace(/<[^>]+>/g, ''))
  const links = [...(parts['word/_rels/document.xml.rels'] || '').matchAll(/Target="(https?:[^"]+)"/g)].map(match => decode(match[1]))
  return { text, links }
}

const headings = [
  ['skills', /^(?:(?:technical|key|core|professional|relevant|it|my|soft|programming|computer)\s+)*(?:skills?|competencies|proficiencies|expertise|technologies|tech stack|tools)(?:\s*(?:&|and)\s*(?:skills|technologies|tools|abilities|interests|expertise|competencies))?(?:\s+summary|\s+set)?$/],
  ['education', /^(?:education(?:al)?|academics?)(?:\s+(?:qualifications?|background|details|history|profile))?$|^academic (?:qualifications?|background|details)$|^qualifications?$/],
  ['projects', /^(?:(?:academic|personal|key|major|mini|technical|selected|relevant|notable|college)\s+)*projects?(?:\s+(?:work|experience|undertaken|details))?$/],
  ['experience', /^(?:(?:work|professional|industry|relevant|internship)\s+)*(?:experiences?|internships?|employment(?: history)?|work history)(?:\s*(?:&|and|\/)\s*(?:internships?|training|experience))?$/],
  ['summary', /^(?:(?:professional|career|personal|executive|profile)\s+)*(?:summary|objective|profile|about(?: me)?|overview|introduction|bio)$/],
  ['achievements', /^(?:(?:key|academic|my)\s+)*(?:achievements?|awards?|accomplishments?|honou?rs?|certifications?|certificates?|courses?)(?:\s*(?:&|and|\/)\s*(?:achievements?|awards?|accomplishments?|honou?rs?|certifications?|certificates?|activities|courses?))?$/],
  ['interests', /^(?:(?:personal|my|areas? of)\s+)*(?:interests?|hobbies)(?:\s*(?:&|and)\s*(?:interests?|hobbies|activities))?$/],
  ['other', /^(?:contact(?: (?:me|details|information|info))?|personal (?:details|information|info|profile)|languages?(?: known)?|references?|declaration|links|publications?|strengths?|extra[- ]?curricular(?: activities)?|(?:co[- ]curricular )?activities|volunteer(?:ing)?(?: experience)?|positions? of responsibility|leadership(?: experience)?|coding profiles?)$/],
]
const headingOf = line => {
  const plain = line.toLowerCase().replace(/[^a-z&/\- ]+/g, ' ').replace(/\s+/g, ' ').trim()
  return plain.length <= 45 && headings.find(([, pattern]) => pattern.test(plain))?.[0]
}

// Named tools go to "Technologies"; everything else in a skills section (languages, concepts) goes to "Skills".
const tools = ['React Native', 'React', 'Redux', 'Next.js', 'Angular', 'Vue', 'Svelte', 'Bootstrap', 'Tailwind CSS', 'Tailwind', 'jQuery', 'Node.js', 'Express.js', 'Express', 'NestJS', 'Django', 'Flask', 'FastAPI', 'Spring Boot', 'Spring', 'Hibernate', 'Laravel', '.NET', 'Flutter', 'Android Studio', 'Firebase', 'Supabase', 'MySQL', 'PostgreSQL', 'MongoDB', 'SQLite', 'Redis', 'Oracle', 'GraphQL', 'Docker', 'Kubernetes', 'Jenkins', 'Terraform', 'AWS', 'Azure', 'GCP', 'Google Cloud', 'Linux', 'Git', 'GitHub', 'GitLab', 'Postman', 'VS Code', 'IntelliJ', 'Eclipse', 'Jupyter', 'NumPy', 'Pandas', 'Matplotlib', 'Seaborn', 'Scikit-learn', 'TensorFlow', 'PyTorch', 'Keras', 'OpenCV', 'LangChain', 'Hugging Face', 'Power BI', 'Tableau', 'Excel', 'Figma', 'Adobe XD', 'Photoshop', 'Canva', 'Unity', 'Unreal Engine', 'Blender', 'Arduino', 'Raspberry Pi', 'ESP32', 'MATLAB', 'AutoCAD', 'SolidWorks', 'Selenium', 'Jira', 'WordPress', 'Vercel', 'Netlify']
const languages = ['Python', 'JavaScript', 'TypeScript', 'Java', 'C++', 'C#', 'Golang', 'Kotlin', 'Swift', 'PHP', 'Ruby', 'Rust', 'Dart', 'HTML', 'CSS', 'SQL', 'REST API', 'Data Structures', 'Algorithms', 'OOP', 'DBMS', 'Machine Learning', 'Deep Learning', 'NLP']
const domains = [
  ['Web development', /\b(?:web (?:development|developer|application|app)|full[- ]?stack|front[- ]?end|back[- ]?end|mern|mean stack)\b/i],
  ['Mobile development', /\b(?:android|ios|flutter|react native|mobile (?:app|application|development))\b/i],
  ['Machine learning', /\b(?:machine learning|deep learning|artificial intelligence|neural networks?|computer vision|nlp|tensorflow|pytorch)\b/i],
  ['Data science', /\b(?:data (?:science|scientist|analysis|analytics|analyst|visuali[sz]ation)|power bi|tableau)\b/i],
  ['Cloud & DevOps', /\b(?:cloud computing|devops|kubernetes|docker|aws|azure|ci\/cd)\b/i],
  ['Cybersecurity', /\b(?:cyber ?security|ethical hacking|penetration testing|network security)\b/i],
  ['UI/UX design', /\b(?:ui\s*\/\s*ux|ux design|ui design|user interface design|figma)\b/i],
  ['IoT', /\b(?:iot|internet of things|arduino|raspberry pi|esp32|embedded systems?)\b/i],
  ['Blockchain', /\b(?:blockchain|web3|solidity|smart contracts?)\b/i],
  ['Game development', /\b(?:game development|unity|unreal engine)\b/i],
]
const branches = [
  ['Computer Science (AI & ML)', /(?:computer science|\bcse?\b)[^\n]{0,30}(?:ai\s*(?:&|and|\/)?\s*ml|aiml|artificial intelligence)/i],
  ['Computer Science (Data Science)', /(?:computer science|\bcse?\b)[^\n]{0,30}data science/i],
  ['Computer Science (Cyber Security)', /(?:computer science|\bcse?\b)[^\n]{0,30}cyber ?security/i],
  ['Computer Science', /computer science|\bcse\b|computer engineering|software engineering|computer applications?|\b(?:bca|mca)\b/i],
  ['Artificial Intelligence & Machine Learning', /artificial intelligence|machine learning|\baiml\b|\bai\s*(?:&|and)\s*ml\b/i],
  ['Data Science', /data science/i],
  ['Information Technology', /information technology|\bB\.?\s?Tech\.?\s*[-(,]?\s*IT\b/],
  ['Electronics & Communication', /electronics\s*(?:&|and)\s*(?:tele)?communications?|\bece\b/i],
  ['Electrical & Electronics', /electrical\s*(?:&|and)\s*electronics|\beee\b|electrical engineering/i],
  ['Mechanical Engineering', /mechanical/i], ['Civil Engineering', /civil engineering/i], ['Chemical Engineering', /chemical engineering/i],
  ['Biotechnology', /bio[- ]?technology/i], ['Business Administration', /business administration|\b(?:bba|mba)\b/i], ['Commerce', /\bb\.?\s?com\b|commerce/i],
]

const tidy = line => line.replace(/[​﻿­]/g, '').replace(/[ \t]/g, ' ').replace(/^[\s•●▪◦‣○■□➢➤✓*·-]+/, '').trimEnd()
function fit(text, max) {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const stop = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. ') + 1)
  return (stop > max * .5 ? cut.slice(0, stop) : cut.slice(0, cut.lastIndexOf(' '))).trim()
}
function list(items, max) {
  const seen = new Set(), kept = []
  let length = 0
  for (const item of items) {
    const key = item.toLowerCase()
    if (seen.has(key) || length + item.length + 2 > max) continue
    seen.add(key); kept.push(item); length += item.length + 2
  }
  return kept.join(', ')
}
const mentions = (text, name) => new RegExp('(?<![\\w.+#])' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w+#])', 'i').test(text)

function findName(lines) {
  const candidates = lines.slice(0, 12).flatMap(line => line.split(/\s*[|•,]\s*|\s{3,}/)).map(part => part.replace(/^name\s*[:-]\s*/i, '').trim())
    .filter(part => /^\p{L}[\p{L}\p{M} .'’-]{2,59}$/u.test(part) && !headingOf(part)
      && !/\b(?:resume|curriculum|vitae|cv|developer|engineer|student|designer|analyst|intern|india|university|college|institute|technology|science|street|road|nagar|email|phone|mobile|linkedin|github|portfolio)\b/i.test(part))
  const name = candidates.find(part => { const words = part.split(/\s+/).length; return words >= 2 && words <= 5 }) || (candidates[0] === lines[0]?.trim() ? candidates[0] : '')
  if (!name) return ''
  const plain = name.replace(/\s+/g, ' ')
  return plain === plain.toUpperCase() ? plain.toLowerCase().replace(/(^|[\s.'’-])\p{L}/gu, letter => letter.toUpperCase()) : plain
}

function findCollege(lines) {
  const school = /\b(?:high school|secondary|intermediate|junior college|ssc|hsc|cbse|icse|10th|12th|class (?:x|xii)|vidyalaya)\b/i
  const patterns = [/\b(?:university|college|institute|vidyapeeth|polytechnic)\b/i, /\b(?:institution|academy|niat|nxtwave|iit|nit|iiit|bits|vit|srm)\b/i]
  for (const pattern of patterns) for (const [index, line] of lines.entries()) {
    if (!pattern.test(line) || school.test(line)) continue
    const part = line.split(/\s*[|•·]\s*|\s{3,}|\s[–—-]\s|,\s*|\s*\(?\b(?:19|20)\d\d\b/).find(piece => pattern.test(piece))
    const name = part?.replace(/^.*?\b(?:from|at)\s+/i, '').replace(/[\s:;.(–-]+$/, '').trim()
    if (name) return { name: name.slice(0, 120), index }
  }
  return null
}

// The academic year is worked out from dates such as "2023 - 2027". A new year starts in July.
function findYear(text, whole, now) {
  const written = /\b(?:(1st|2nd|3rd|4th|5th)|(first|second|third|fourth|fifth))[\s-]+year\b/i.exec(whole)
  if (written) return ['1st year', '2nd year', '3rd year', '4th year', '5th year'][written[1] ? Number(written[1][0]) - 1 : ['first', 'second', 'third', 'fourth', 'fifth'].indexOf(written[2].toLowerCase())]
  if (/\b(?:m\.?\s?tech|mca|mba|m\.?\s?sc|master|postgraduate|ph\.?d)\b/i.test(text)) return 'Postgraduate'
  const range = /\b(20\d\d)\b[^\d\n]{1,20}(?:\b(20\d\d)\b|\b(\d\d)\b|present|current|now|ongoing|pursuing)/i.exec(text)
  const only = !range && /\b(?:expected|graduat\w*|passing|batch)\b[^\d\n]{0,25}\b(20\d\d)\b/i.exec(text)
  const end = range ? Number(range[2] || (range[3] ? '20' + range[3] : 9999)) : only ? Number(only[1]) : 0
  const start = range ? Number(range[1]) : end - (/\b(?:b\.?\s?sc|bca|b\.?\s?com|bba)\b/i.test(text) ? 3 : 4)
  const current = now.getFullYear() - (now.getMonth() >= 6 ? 0 : 1)
  const year = current - start + 1
  return end > current && year >= 1 && year <= 5 ? ['1st year', '2nd year', '3rd year', '4th year', '5th year'][year - 1] : ''
}

export function parseResume(text, links = [], now = new Date()) {
  const lines = text.normalize('NFKC').split(/\r?\n/).map(tidy).filter(line => line.trim())
  const sections = { top: [] }
  let current = 'top'
  for (const line of lines) {
    const heading = headingOf(line)
    if (heading) { current = heading; sections[current] ||= []; continue }
    // "Skills: Python, Java" on one line
    const inline = /^([^:]{4,40}):\s*(.+)$/.exec(line)
    const named = inline && current !== 'skills' && headingOf(inline[1])
    if (named && named !== 'other') { current = named; (sections[current] ||= []).push(inline[2]); continue }
    sections[current].push(line)
  }
  const join = (...keys) => keys.flatMap(key => sections[key] || []).map(line => line.trim())
  const whole = lines.join('\n')
  const result = { name: findName(lines) }

  // Links: written in the text or behind clickable words. A repository link still gives the GitHub profile.
  const everything = [whole, ...links].join('\n')
  const github = /github\.com\/([a-z\d](?:[a-z\d-]{0,38}))(?![\w-])/i.exec(everything)
  const linkedin = /linkedin\.com\/in\/([\w%-]{3,100})/i.exec(everything)
  if (github && !['features', 'topics', 'orgs', 'about'].includes(github[1].toLowerCase())) result.github = 'https://github.com/' + github[1]
  if (linkedin) result.linkedin = 'https://www.linkedin.com/in/' + linkedin[1]
  const site = [...(sections.top || []), ...lines.filter(line => /\b(?:portfolio|website)\b/i.test(line))].join(' ')
    .match(/(?:https?:\/\/|www\.)[^\s|,;)]+|\b[\w-]+\.(?:vercel\.app|netlify\.app|github\.io|dev|me)\b[^\s|,;)]*/gi)
    ?.find(url => !/linkedin\.com|\/\/(?:www\.)?github\.com|leetcode|hackerrank|codechef|geeksforgeeks|@/i.test(url))
  if (site) result.portfolio = 'https://' + site.replace(/^https?:\/\//i, '').replace(/[.]+$/, '')

  // Study details: prefer the education section, and only the lines around the college (not the school).
  const education = sections.education?.length ? join('education') : lines.filter(line => /\b(?:b\.?\s?tech|b\.?\s?e\b|b\.?\s?sc|bca|bba|b\.?\s?com|m\.?\s?tech|mca|mba|university|college|institute)\b/i.test(line))
  const college = findCollege(education)
  const near = (college ? education.slice(Math.max(0, college.index - 2), college.index + 4) : education.slice(0, 5))
    .filter(line => !/\b(?:ssc|hsc|cbse|10th|12th|intermediate|secondary|high school)\b/i.test(line)).join('\n')
  if (college) result.college = college.name
  result.branch = branches.find(([, pattern]) => pattern.test(near))?.[0] || ''
  result.year = findYear(near, [...(sections.top || []), ...(sections.summary || []), near].join('\n'), now)

  // Skills: split the section into items, or look for known names when there is no such section.
  const listed = join('skills').flatMap(line => line.replace(/^[^:,]{2,40}:\s*/, '').split(/\s*[,;|•●▪·]\s*|\s{3,}|\s[–—]\s/))
    .map(item => item.replace(/[.\s]+$/, '').trim()).filter(item => item.length >= 1 && item.length <= 40 && item.split(/\s+/).length <= 5 && !/^(?:and|etc|basics?)$/i.test(item))
  const known = new Set(tools.map(name => name.toLowerCase()).concat('node', 'nodejs', 'reactjs', 'react.js', 'expressjs', 'vs code', 'mongo db', 'git & github', 'git/github'))
  if (listed.length) {
    result.skills = list(listed.filter(item => !known.has(item.toLowerCase())), 300)
    result.technologies = list(listed.filter(item => known.has(item.toLowerCase())), 300)
  } else {
    result.skills = list(languages.filter(name => mentions(whole, name)), 300)
    result.technologies = list(tools.filter(name => mentions(whole, name)), 300)
  }
  result.domains = list(domains.filter(([, pattern]) => pattern.test(join('top', 'summary', 'skills', 'projects', 'experience').join('\n'))).map(([name]) => name), 300)

  result.bio = fit(join('summary').join(' ').replace(/\s+/g, ' '), 750)
  result.experience = fit(join('experience', 'projects').join('\n'), 750)
  result.achievements = fit(join('achievements').join('\n'), 750)
  result.interests = list(join('interests').flatMap(line => line.split(/\s*[,;|•]\s*/)).map(item => item.trim()).filter(item => item && item.length <= 40), 300)
  return Object.fromEntries(Object.entries(result).filter(([, value]) => value))
}
