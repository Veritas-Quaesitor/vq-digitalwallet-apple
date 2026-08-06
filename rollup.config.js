const { babel } = require("@rollup/plugin-babel");
const { nodeResolve } = require("@rollup/plugin-node-resolve");
const terser = require("@rollup/plugin-terser");
const { readFileSync } = require("node:fs");

const pkg = JSON.parse(readFileSync("./package.json", "utf8"));
const production = process.env.BUILD !== "development";
const banner = `/*!
 * VQ Apple Pay Web SDK v${pkg.version}
 * Released under the ${pkg.license} License.
 */`;

module.exports = {
  input: "src/browser-global.ts",
  output: {
    file: "docs/vq-apple-pay.js",
    format: "iife",
    name: "VqApplePay",
    sourcemap: false,
    banner,
  },
  context: "window",
  plugins: [
    nodeResolve({ extensions: [".js", ".ts"] }),
    babel({
      babelHelpers: "bundled",
      exclude: "node_modules/**",
      extensions: [".js", ".ts"],
      presets: [
        ["@babel/preset-env", { targets: "> 1%, last 2 versions, not dead" }],
        "@babel/preset-typescript",
      ],
    }),
    ...(production ? [terser()] : []),
  ],
};
