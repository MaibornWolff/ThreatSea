import "#utils/translations.ts"; // initialises i18next with all namespaces as a side effect
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import type { ProjectReport } from "#api/types/project.types.ts";
import { AssetsDetailsPage } from "#view/report/pages/assetsDetails.report.page.tsx";
import { ComponentsDetailsPage } from "#view/report/pages/componentsDetails.report.page.tsx";
import { MeasuresDetailsPage } from "#view/report/pages/measures.report.page.tsx";
import { ThreatsDetailsPage } from "#view/report/pages/threatsDetails.report.page.tsx";
import { ThreatsListPage } from "#view/report/pages/threatsList.report.page.tsx";
import fixtureData from "#view/report/testData/project-report.fixture.json";

const report = fixtureData as unknown as ProjectReport;
const pageProps = { ...report, indexCallback: () => undefined, language: "en", date: "2025-01-15" };
const threatPageProps = { ...pageProps, logo: undefined };

// The react-pdf primitives are plain element names ("VIEW", "TEXT", "LINK"), so a page renders into the DOM
// without producing a PDF.
const renderPage = (page: ReactElement): HTMLElement => render(page).container;

const anchorIds = (page: HTMLElement): string[] =>
    [...page.querySelectorAll("[id]")]
        .map((element) => element.getAttribute("id") ?? "")
        .filter((id) => !id.startsWith("chapter-"));

const links = (page: HTMLElement): [string | null, string | null][] =>
    [...page.querySelectorAll("link[src]")].map((link) => [link.getAttribute("src"), link.textContent]);

const textOfAnchor = (page: HTMLElement, anchorId: string): string =>
    page.querySelector(`[id="${anchorId}"] text`)?.textContent ?? "";

const renderThreatsDetailsPage = () =>
    renderPage(<ThreatsDetailsPage {...threatPageProps} showComponentsPage showAssetsPage showMeasuresPage />);

describe("PDF report pages – references", () => {
    beforeEach(() => {
        // React warns about the casing of every react-pdf primitive ("VIEW", "TEXT") when it renders them into the DOM.
        vi.spyOn(console, "error").mockImplementation(() => undefined);
    });

    it("heads every asset with its reference and anchors it by that reference", () => {
        const page = renderPage(<AssetsDetailsPage {...pageProps} />);

        expect(anchorIds(page)).toEqual(["asset-A-7", "asset-A-8"]);
        expect(textOfAnchor(page, "asset-A-7")).toBe("A-7 Customer Database");
        expect(textOfAnchor(page, "asset-A-8")).toBe("A-8 Authentication Service");
    });

    it("heads every component with its reference and anchors it by that reference", () => {
        const page = renderPage(<ComponentsDetailsPage {...pageProps} />);

        expect(anchorIds(page)).toEqual(["component-C-3", "component-C-5"]);
        expect(textOfAnchor(page, "component-C-3")).toBe("C-3 Database Server");
        expect(textOfAnchor(page, "component-C-5")).toBe("C-5 Login Form");
    });

    it("heads every measure with its reference and links its threats by their references", () => {
        const page = renderPage(<MeasuresDetailsPage {...pageProps} />);

        expect(anchorIds(page)).toEqual(["measure-M-14"]);
        expect(textOfAnchor(page, "measure-M-14")).toBe("M-14 Input Validation");
        expect(links(page)).toEqual([["#threat-T-4.2", "T-4.2 SQL Injection"]]);
    });

    it("lists generic threats and their threats by reference in the order of the report data", () => {
        const page = renderPage(<ThreatsListPage {...threatPageProps} />);

        const references = [...page.querySelectorAll("text")]
            .map((text) => text.textContent ?? "")
            .filter((text) => /^T-\d/.test(text));
        expect(references).toEqual(["T-4", "T-4.2", "T-2", "T-2.1"]);
        expect(links(page).map(([target]) => target)).toEqual(["#threat-T-4.2", "#threat-T-2.1"]);
    });

    it("anchors every threat by its reference and links components, assets and measures by theirs", () => {
        const page = renderThreatsDetailsPage();

        expect(anchorIds(page)).toEqual(["threat-T-4.2", "threat-T-2.1"]);
        expect(textOfAnchor(page, "threat-T-4.2")).toBe("T-4.2");
        expect(links(page)).toEqual([
            ["#component-C-3", "C-3 Database Server"],
            ["#asset-A-7", "A-7 Customer Database"],
            ["#measure-M-14", "M-14 Input Validation"],
            ["#component-C-5", "C-5 Login Form"],
            ["#asset-A-8", "A-8 Authentication Service"],
        ]);
    });

    it("has a matching anchor for every link target across the pages", () => {
        const pages = [
            renderPage(<AssetsDetailsPage {...pageProps} />),
            renderPage(<ComponentsDetailsPage {...pageProps} />),
            renderPage(<MeasuresDetailsPage {...pageProps} />),
            renderPage(<ThreatsListPage {...threatPageProps} />),
            renderThreatsDetailsPage(),
        ];
        const anchors = new Set(pages.flatMap(anchorIds));
        const targets = pages.flatMap((page) => links(page).map(([target]) => target?.replace(/^#/, "")));

        expect(targets.length).toBeGreaterThan(0);
        expect(targets.filter((target) => !anchors.has(target ?? ""))).toEqual([]);
    });

    it("prints no ID line and no database ids next to the references", () => {
        const page = renderThreatsDetailsPage();

        expect(page.textContent).not.toMatch(/ID:/);
    });
});
