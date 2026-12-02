import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  auth: true,
  aiGateway: true,
  buckets: {
    "south-mt-workbooks": {},
    "south-mt-exports": {},
  },
  functions: {
    salesinsights: {
      name: "sales-insights",
      source: "functions/salesinsights.mjs",
    },
    processworkbook: {
      name: "process-workbook",
      source: "functions/processworkbook.mjs",
    },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
