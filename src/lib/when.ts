/** "12:31" for today, "Tue 12:31" for another day. */
export const when = (iso: string): string => {
  const date = new Date(iso)
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString('en-GB', { weekday: 'short' })} ${time}`
}
