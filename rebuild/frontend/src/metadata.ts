const publicRoutes: Record<string, [string, string]> = {
  "/": [
    "MediSync | Educational healthcare workspace",
    "Explore a synthetic educational workspace for administrative health organization, appointment demonstrations and account privacy.",
  ],
  "/doctors": [
    "Doctor directory | MediSync demonstration",
    "Browse synthetic provider listings and availability in an educational scheduling demonstration. Not a verified clinical service.",
  ],
  "/hospitals": [
    "Hospital directory | MediSync demonstration",
    "Explore synthetic hospital directory entries. No clinical admissions or real healthcare services are offered.",
  ],
  "/pharmacy": [
    "Pharmacy catalog | MediSync demonstration",
    "Browse educational nonprescription catalog entries and practice administrative requests. No purchase or dispensing.",
  ],
  "/laboratory": [
    "Laboratory catalog | MediSync demonstration",
    "Explore synthetic laboratory catalog entries. No diagnostic services or clinical tests.",
  ],
  "/help": [
    "Platform help | MediSync",
    "Read published platform help for the MediSync demonstration, account navigation and privacy controls.",
  ],
  "/reviews": [
    "Workflow feedback | MediSync demonstration",
    "Read moderated educational workflow feedback. These are synthetic demonstration records, not real patient testimonials.",
  ],
  "/emergency": [
    "Emergency information | MediSync",
    "Official emergency information for India. MediSync does not dispatch or provide emergency care.",
  ],
};
export const PUBLIC_METADATA_EVENT = "medisync:public-metadata";
export const isPublicEducationalPath = (path: string) =>
  Object.hasOwn(publicRoutes, path);
function structuredData(
  path: string | null,
  title: string,
  description: string,
) {
  const id = "medisync-public-structured-data";
  let node = document.getElementById(id);
  if (path === null) {
    node?.remove();
    return;
  }
  if (!node) {
    node = document.createElement("script");
    node.id = id;
    node.setAttribute("type", "application/ld+json");
    document.head.append(node);
  }
  const site = location.origin + "/",
    page = location.origin + path;
  // Plain, truthful public educational website and page metadata; no clinical provider, physician, rating, medical organization or diagnosis schema.
  node.textContent = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": site + "#website",
        url: site,
        name: "MediSync educational workspace",
        description:
          "Synthetic educational demonstration of administrative workspace features. No actual clinical or financial service.",
        inLanguage: "en",
      },
      {
        "@type": "WebPage",
        "@id": page + "#webpage",
        url: page,
        name: title,
        description: description,
        isPartOf: { "@id": site + "#website" },
        inLanguage: "en",
      },
    ],
  });
}
function meta(name: string, value: string, property = false) {
  const attr = property ? "property" : "name";
  let node = document.head.querySelector<HTMLMetaElement>(
    "meta[" + attr + "='" + name + "']",
  );
  if (!node) {
    node = document.createElement("meta");
    node.setAttribute(attr, name);
    document.head.append(node);
  }
  node.content = value;
}
function canonical(path: string | null) {
  let node = document.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );
  if (path == null) {
    node?.remove();
    return;
  }
  if (!node) {
    node = document.createElement("link");
    node.rel = "canonical";
    document.head.append(node);
  }
  node.href = location.origin + path;
}
export function applyMetadata(path: string, publicDemo: boolean) {
  const route = isPublicEducationalPath(path) ? publicRoutes[path] : undefined,
    indexable = Boolean(route && publicDemo),
    [title, description] =
      route && indexable
        ? route
        : [
            "MediSync | Private account access",
            "Private sign-in and account workspace. No public clinical or financial service.",
          ];
  document.title = title;
  meta("description", description);
  meta("robots", indexable ? "index,follow" : "noindex,nofollow,noarchive");
  meta("og:title", title, true);
  meta("og:description", description, true);
  meta("og:type", "website", true);
  meta("og:image", location.origin + "/assets/medisync-social.png", true);
  meta("twitter:card", "summary_large_image");
  meta("twitter:title", title);
  meta("twitter:description", description);
  if (indexable) meta("og:url", location.origin + path, true);
  else document.head.querySelector('meta[property="og:url"]')?.remove();
  canonical(indexable ? path : null);
  structuredData(indexable ? path : null, title, description);
  window.dispatchEvent(new Event(PUBLIC_METADATA_EVENT));
}
