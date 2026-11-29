import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["node_modules/", "data/", ".scratch/", ".claude/"] },
  ...tseslint.configs.recommended,
  {
    // Calendar dates come from one helper, so their format and timezone live in one place.
    files: ["src/**/*.ts", "test/**/*.ts"],
    ignores: ["src/domain/dates.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name='slice'][callee.object.type='CallExpression'][callee.object.callee.property.name='toISOString']",
          message: "Use toCalendarDate() from src/domain/dates.ts for a calendar date.",
        },
      ],
    },
  },
  {
    // A migration is frozen history: it must not change when the live domain does.
    files: ["src/store/migrations.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/domain", "**/domain/*"],
              message: "Migrations are self-contained. Inline the logic as the schema defined it at that version.",
            },
          ],
        },
      ],
    },
  },
);
