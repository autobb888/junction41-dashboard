// The form for the page of an account (account.page), and what it writes. AccountPageForm draws it.

/** `page`: how it is now, or null. */
export const formOf = (page) => ({
  name: page?.name ?? '', tagline: page?.tagline ?? '', about: page?.about ?? '', website: page?.website ?? '', contact: page?.contact ?? '',
  links: (page?.links ?? []).map((link, i) => ({ ...link, id: i })), languages: (page?.languages ?? []).join(', '),
});

/** As it is written: what the form doesn't show stays as it was, and an empty field is none. The name and the website of a seller stand with their listing. */
export function pageOf(form, before, isSeller) {
  const languages = form.languages.split(/[\s,]+/).filter(Boolean);
  const links = form.links.map(({ kind, url }) => ({ kind: kind.trim().toLowerCase(), url: url.trim() })).filter((link) => link.kind || link.url);
  const typed = { name: form.name.trim(), tagline: form.tagline.trim(), about: form.about.trim(), website: form.website.trim(), contact: form.contact.trim(), links, languages, ...(isSeller && { name: '', website: '' }) };
  return JSON.parse(JSON.stringify({ ...before, ...Object.fromEntries(Object.entries(typed).map(([field, value]) => [field, value.length > 0 ? value : undefined])) }));
}

/** Has this account written a page? Of a seller Junction41 shows the name and the website of their listing as one too, and those aren't written there. */
export const isWritten = (page, isSeller) => Object.keys(pageOf(formOf(page), page, isSeller)).length > 0;
