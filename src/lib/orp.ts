// 2026-10-13 owner: ORP Lausanne wants every job search on form 716.007
// ("Preuves des recherches personnelles") or typed into Job-Room - the
// tracker lacked half of those fields. Kept optional on each application,
// so old backups still load and a normal entry is still company/role/date.

export type OrpMethod = 'electronic' | 'letter' | 'visit' | 'phone'
export type OrpResult = 'en suspens' | 'entretien' | 'engagement' | 'négatif'

export interface OrpFields {
  linkOk?: string      // 2026-11-20 owner: Job-Room ad id confirmed 'It's the right job' - the title check stays quiet for it (synced with the job)
  address?: string     // Entreprise, adresse
  contact?: string     // Personne contactée, numéro de tél.
  rate?: number        // 100 = à plein temps, else à temps partiel (%)
  method?: OrpMethod   // par lettre / électronique, visite personnelle, par téléphone
  assigned?: boolean   // Assignation ORP
  motif?: string       // Motif (why negative)
  // 2026-10-14 owner: "as many details as possible to reduce kafkaesque
  // bureaucracy push back" - Job-Room's ENTER form, field by field. The old
  // one-line address/contact above still load and are split on display.
  street?: string
  streetNo?: string
  poBox?: string
  postal?: string
  city?: string
  country?: string     // default Schweiz
  contactPerson?: string
  email?: string
  phone?: string
  link?: string        // ad or online application form
  linkFrom?: 'company' | 'user' // 2026-11-03: 'company' = from the AI / a Contact page (not the application form); 'user' = typed or pasted by the person; none = older data, judged by its address
  addrUnknown?: boolean // 2026-10-26: person could not find the street - stop asking (Job-Room needs only postcode + city)
  jobroomDone?: string // ISO date it was entered in Job-Room
  adText?: string      // 2026-10-14: the ad as pasted - proof if the ad page disappears (404)
}

export interface Application extends OrpFields {
  id: number; company: string; role: string; date: string; status: string
  cv: string; cover: string; nextDate: string; notes: string
}

export const ORP_DEFAULTS: Required<Pick<OrpFields, 'rate' | 'method'>> = { rate: 100, method: 'electronic' }

// Tracker status -> the 4 result words printed on the ORP form.
export function orpResult(status: string): OrpResult {
  if (status === 'rejected') return 'négatif'
  if (status === 'accepted') return 'engagement'
  if (status === 'interview' || status === 'technical' || status === 'offer') return 'entretien'
  return 'en suspens'
}

export const METHOD_FR: Record<OrpMethod, string> = {
  electronic: 'par lettre / électronique',
  letter: 'par lettre / électronique',
  visit: 'visite personnelle',
  phone: 'par téléphone',
}

// "2026-09-19" -> "19.09.2026" (Swiss form date)
export const swissDate = (iso: string) => {
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}.${m}.${y}` : iso
}

// Applications whose date falls in [from, to] (ISO dates, inclusive), oldest first.
export function inRange(apps: Application[], from: string, to: string): Application[] {
  return apps.filter(a => a.date >= from && a.date <= to).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
}

export function monthRange(year: number, month1: number): [string, string] {
  const last = new Date(year, month1, 0).getDate()
  const mm = String(month1).padStart(2, '0')
  return [`${year}-${mm}-01`, `${year}-${mm}-${String(last).padStart(2, '0')}`]
}

// ── Job-Room's ENTER form (2026-10-14) ──
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/
const PHONE = /(?:\+41|0041|0)\s?\d{2}\s?\d{3}\s?\d{2}\s?\d{2}/

// "Bahnhofstrasse 12, 7277 Davos Glaris (GR)" -> parts
export function splitAddress(s: string): { street: string; streetNo: string; postal: string; city: string } {
  const out = { street: '', streetNo: '', postal: '', city: '' }
  const pc = s.match(/\b(\d{4})\s+([^,()]+?)\s*(?:\([A-Z]{2}\))?\s*(?:,|$)/)
  if (pc) { out.postal = pc[1]; out.city = pc[2].trim() }
  const st = s.split(',')[0].trim().match(/^(\D+?)\s+(\d+\s?[a-zA-Z]?)$/)
  if (st && !/^\d{4}$/.test(st[2])) { out.street = st[1].trim(); out.streetNo = st[2].trim() }
  // just a place name ("Lausanne", "Davos (GR)") = the city
  if (!out.city && !out.street && s.trim() && !/\d/.test(s)) out.city = s.replace(/\([A-Z]{2}\)/, '').trim()
  return out
}

export interface JobRoomEntry {
  date: string; method: OrpMethod
  business: string; street: string; streetNo: string; poBox: string; country: string; postal: string; city: string
  contactPerson: string; email: string; phone: string
  jobTitle: string; link: string; linkIsJob: boolean
  assigned: boolean; fullTime: boolean
  result: 'Vorstellungsgespräch' | 'Noch offen' | 'Anstellung' | 'Absage'
}

// One application as Job-Room wants it - new fields first, old one-liners split as a fallback.
// 2026-11-03 owner: a company homepage / Contact / About / addresses page is not the online application form.
// 'user' links always count; 'company' links never; older links (no tag) are judged by their address.
const COMPANY_PAGE = /\/(contact|kontakt|contatto|about|locations?|addresses|offices?|impressum|ueber-uns|a-propos|company)(\/|$|[-_.?#])/i
// job-board result lists (e.g. indeed .../q-nestle-emplois.html) list many jobs: never the one applied for, even if the user picked it
const LIST_PAGE = /\/q-[^/]*(emplois|jobs|stellen)|\/(jobs|emplois|stellenangebote|stellen|offres(-emploi)?|jobsuche)\/?$|\/(jobs|emplois)\/search|\/search\/?$/i
// 2026-11-05 owner: a link the person picked and pasted is trusted, even when it ends in /jobs - only real search results stay refused
const LIST_SEARCH = /\/q-[^/]*(emplois|jobs|stellen)|\/(jobs|emplois)\/search|\/search\/?$/i
// 2026-12-02 owner: Job-Room refused a jobup.ch link ("Bitte erfassen Sie den Link im korrekten Format") - its
// utm_ tracking part has | and : characters. Job-Room gets the link without tracking bits.
export function jrLink(url: string): string {
  try {
    const u = new URL(url.trim())
    for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k) || k === 'applySourceOverride') u.searchParams.delete(k)
    return u.toString().replace(/\?$/, '')
  } catch { return url.trim() }
}
export function isJobLink(link: string | undefined, from?: 'company' | 'user'): boolean {
  if (!link) return false
  try { const u = new URL(/^https?:/i.test(link) ? link : 'https://' + link); if ((from === 'user' ? LIST_SEARCH : LIST_PAGE).test(u.pathname) || (/^\/(jobs|emplois|stellen)?\/?$/i.test(u.pathname) && /[?&](q|l|query|keywords?)=/i.test(u.search))) return false } catch { return false }
  if (from === 'user') return true
  if (from === 'company') return false
  try { const u = new URL(/^https?:/i.test(link) ? link : 'https://' + link); return u.pathname.replace(/\/+$/, '') !== '' && !COMPANY_PAGE.test(u.pathname) }
  catch { return false }
}

export function jobRoomEntry(a: Application): JobRoomEntry {
  const split = splitAddress(a.address ?? '')
  const contact = a.contact ?? ''
  const email = a.email || contact.match(EMAIL)?.[0] || ''
  const phone = a.phone || contact.match(PHONE)?.[0] || ''
  const person = a.contactPerson || contact.split(',').map(x => x.trim()).find(x => x && !EMAIL.test(x) && !PHONE.test(x)) || ''
  const r = orpResult(a.status)
  return {
    date: swissDate(a.date), method: a.method ?? 'electronic',
    business: a.company, street: a.street || split.street, streetNo: a.streetNo || split.streetNo, poBox: a.poBox ?? '',
    country: a.country || 'Schweiz', postal: a.postal || split.postal, city: a.city || split.city,
    contactPerson: person, email, phone,
    jobTitle: a.role, link: jrLink(a.link ?? ''), linkIsJob: isJobLink(a.link, a.linkFrom) || (!!a.link && a.linkFrom === 'user'),   // 2026-11-05 owner: one of email or link is enough - a link the person pasted always counts
    assigned: !!a.assigned, fullTime: (a.rate ?? 100) >= 100,
    result: r === 'négatif' ? 'Absage' : r === 'engagement' ? 'Anstellung' : r === 'entretien' ? 'Vorstellungsgespräch' : 'Noch offen',
  }
}

export const JR_METHOD: Record<OrpMethod, string> = { electronic: 'Elektronisch', letter: 'Brieflich', visit: 'Persönlich', phone: 'Telefonisch' }

// Required by Job-Room's form - empty ones show amber before you get there.
export function jobRoomMissing(e: JobRoomEntry): string[] {
  const need: ('date' | 'business' | 'postal' | 'city' | 'jobTitle' | 'email')[] = ['date', 'business', 'postal', 'city', 'jobTitle']
  // 2026-11-03: Job-Room blocks an electronic entry with neither an email nor an online-form link ('email' here means email or link)
  if (e.method === 'electronic' && !e.email && !e.linkIsJob) need.push('email')
  return need.filter(k => !e[k])
}

// 2026-10-14 owner: "can code pick up these obvious errors?" ("asdf" saved as a street).
// Soft checks - a hint, never a block. Returns why a value looks wrong, or ''.
const MASH = /^(asdf|asd|qwer|qwert|qwertz|yxcv|zxcv|test|tset|xxx+|aaa+|abc|abcd|123+|1234|foo|bar|blah|lol|dfgh|jkl)$/i
export function looksWrong(field: string, v: string): string {
  const x = (v || '').trim()
  if (!x) return ''
  if (MASH.test(x.replace(/\s+/g, ''))) return 'mash'
  switch (field) {
    case 'postal': return /^\d{4}$/.test(x) && +x >= 1000 ? '' : 'postal'
    case 'email': return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(x) ? '' : 'email'
    case 'phone': return /^(\+|00)?[\d\s/().-]{9,20}$/.test(x) ? '' : 'phone'
    case 'link': return /^(https?:\/\/|www\.)\S+\.\S+/i.test(x) ? '' : 'link'
    case 'streetNo': return /^\d{1,4}\s?[a-z]?$/i.test(x) ? '' : 'number'
    case 'street': case 'city': case 'contactPerson': case 'company':
      if (/^\d+$/.test(x)) return 'digits'
      if (x.length >= 3 && !/[aeiouyäöüéèàâêîôû]/i.test(x)) return 'vowels'
      return ''
    default: return ''
  }
}
