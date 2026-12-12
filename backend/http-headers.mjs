// Convert fetch Headers for Node's res.writeHead. Object.fromEntries(headers) would keep only the
// last Set-Cookie, silently dropping the others (for example the session cookie after Google sign-in).
export function nodeHeaders(headers) {
  const result = {}
  for (const [name, value] of headers) if (name !== 'set-cookie') result[name] = value
  const cookies = headers.getSetCookie()
  if (cookies.length) result['set-cookie'] = cookies
  return result
}
