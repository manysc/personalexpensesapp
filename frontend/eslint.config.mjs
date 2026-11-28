import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// eslint-config-next 16 ships flat configs only; the legacy .eslintrc "extends" form fails to load.
const eslintConfig = [...nextVitals, ...nextTs];

export default eslintConfig;
