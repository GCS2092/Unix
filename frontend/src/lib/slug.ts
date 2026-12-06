/** Convertit un libelle en slug URL (minuscules, accents retires, tirets). */
export function slugify(s: string): string {
  const cleaned = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  let out = ""
  let dash = false
  for (const ch of cleaned) {
    if ((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9")) {
      out += ch
      dash = false
    } else if (out !== "" && !dash) {
      out += "-"
      dash = true
    }
  }
  return (out.endsWith("-") ? out.slice(0, -1) : out) || "certificat"
}
