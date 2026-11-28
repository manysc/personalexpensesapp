import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// eslint-config-next 16 ships flat configs only; the legacy .eslintrc "extends" form fails to load.
const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // React Compiler rule new in eslint-config-next 16. Every page loads data with
      // setLoading(true) + fetch inside useEffect, which it flags; the app doesn't use the
      // compiler, so keep it visible as a warning until data loading is refactored.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
];

export default eslintConfig;
