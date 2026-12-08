// @ts-check
import starlight from "@astrojs/starlight";
import { satteri } from "@astrojs/markdown-satteri";
import { defineConfig, passthroughImageService } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";

// Set by the publish workflow from actions/configure-pages, so the build follows the Pages URL.
// Locally the docs are served from the root.
const site = process.env.DOCS_SITE || undefined;
const base = process.env.DOCS_BASE || "/";

/**
 * Prefixes root-relative Markdown links (`/user-manual/`) with the base path, so the docs link
 * between pages without knowing where they are published. As an mdast plugin it runs before the
 * links validator (a hast plugin), which then checks the prefixed link.
 *
 * @param {any} node a link, or the definition of a reference-style link (`[ref]: /user-manual/`)
 * @param {any} ctx
 */
function prefixUrl(node, ctx) {
    const prefix = base.replace(/\/$/, "");
    if (prefix && node.url.startsWith("/") && !node.url.startsWith("//")) {
        ctx.setField(node, "url", prefix + node.url);
    }
}

const baseLinks = { name: "base-links", link: prefixUrl, definition: prefixUrl };

export default defineConfig({
    site,
    base,
    trailingSlash: "always",
    markdown: { processor: satteri({ mdastPlugins: [baseLinks] }) },
    // Copy images as-is instead of optimizing them, avoids the native `sharp` dependency
    image: { service: passthroughImageService() },
    // The old mkdocs URLs are kept working by the pages in src/pages/, which preserve the #fragment
    integrations: [
        starlight({
            title: "ThreatSea",
            customCss: ["./src/styles/custom.css"],
            social: [{ icon: "github", label: "GitHub", href: "https://github.com/MaibornWolff/ThreatSea" }],
            // Fail the build on broken internal links; the OIDC guide intentionally links to local dev services
            plugins: [starlightLinksValidator({ errorOnLocalLinks: false })],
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
