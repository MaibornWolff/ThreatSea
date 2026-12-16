import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
    test: {
        include: ["./tests/**/*.{test,spec}.ts"],
        globals: true,
        environment: "node",
        clearMocks: true,
        coverage: {
            include: ["src"],
            provider: "v8",
            reporter: ["text", "lcov", "html", "cobertura"],
            thresholds: {
                branches: 85,
                functions: 90,
                lines: 90,
                statements: 90,
            },
            reportsDirectory: path.resolve(import.meta.dirname, "coverage"),
        },
    },
});
