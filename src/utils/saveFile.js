// A file that came out of a sealed hire, on its way to the disk of whoever reads it. It came from somebody they don't know, and nobody looked at it.
const RUNS = /\.(?:app|apk|appimage|appref-ms|bash|bat|chm|cmd|com|command|cpl|csh|deb|desktop|dll|dmg|docm|dotm|exe|gadget|hta|html?|inf|iso|img|jar|jnlp|jse?|ksh|lnk|mht(?:ml)?|msc|msh\d?|msi|msp|mst|one|pif|pkg|potm|ppam|ppsm|pptm|ps[12]?|ps1xml|psm1|py|pyw|reg|rpm|run|scf|scr|sct|settingcontent-ms|sh|shs|sldm|svgz?|terminal|url|vbe?|vbs|vhdx?|workflow|wsc|wsf|wsh|xhtml?|xlam|xll|xlsm|xltm|zsh)$/i;

/** Does opening a file with this name start something, also with characters behind it that a system leaves away? */
export const canRun = (name) => RUNS.test(String(name).replace(/[\s.\p{Cc}\p{Cf}]+$/gu, ''));

/** Hands it to the browser, which puts it where downloads go. It is never opened on this website. */
export function saveFile({ name, blob }) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
