// @ts-check
import starlight from "@astrojs/starlight";
import { defineConfig, passthroughImageService } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";

// Set by the publish workflow from actions/configure-pages, so the build follows the Pages URL.
// Locally the docs are served from the root.
const site = process.env.DOCS_SITE || undefined;
const base = process.env.DOCS_BASE || "/";

export default defineConfig({
    site,
    base,
    trailingSlash: "always",
    // Copy images as-is instead of optimizing them, avoids the native `sharp` dependency
    image: { service: passthroughImageService() },
    // The old mkdocs URLs are kept working by the pages in src/pages/, which preserve the #fragment
    integrations: [
        starlight({
            title: "ThreatSea",
            customCss: ["./src/styles/custom.css"],
            social: [{ icon: "github", label: "GitHub", href: "https://github.com/MaibornWolff/ThreatSea" }],
            // Fail the build on broken internal links; the OIDC guide intentionally links to local dev services.
            // Links between pages are relative because the base path is only known at build time,
            // and the validator skips relative links.
            plugins: [starlightLinksValidator({ errorOnLocalLinks: false, errorOnRelativeLinks: false })],
            sidebar: [
                { label: "Home", link: "/" },
                { label: "User Manual", slug: "user-manual" },
                {
                    label: "Technical Documentation",
                    items: ["technical-documentation/openid-connect-setup"],
                },
                { label: "Developer Setup", slug: "developer-setup" },
            ],
        }),
    ],
});
