const path = require("path");
const webpack = require("webpack");
const CopyPlugin = require("copy-webpack-plugin");
const TerserPlugin = require("terser-webpack-plugin");
const { ThirdPartyNoticesPlugin } = require("./scripts/third-party-notices");
const { normalizeTarget, manifestForTarget, assertEnvTargetNotEmpty } = require("./scripts/manifest-target");

// AR-09：background.js 是扩展后台脚本，从本地包加载，不走网络，webpack 默认 244 KiB 的
// "web performance" 告警对它没有意义（主要是 HTML→Markdown 转换 + PDF 解析内核）。
// 只把这一个已知大包移出默认检查，其余入口仍按默认 244 KiB 告警；
// background.js 另设 500 KiB 预算，超出照样告警，防止它悄悄继续变大。
const BACKGROUND_BUDGET = 500 * 1024;
class BackgroundBudgetPlugin {
  apply(compiler) {
    compiler.hooks.thisCompilation.tap("BackgroundBudgetPlugin", (compilation) => {
      compilation.hooks.processAssets.tap(
        { name: "BackgroundBudgetPlugin", stage: webpack.Compilation.PROCESS_ASSETS_STAGE_REPORT },
        (assets) => {
          const a = assets["background.js"];
          if (a && a.size() > BACKGROUND_BUDGET) {
            compilation.warnings.push(new webpack.WebpackError(
              `background.js (${Math.round(a.size() / 1024)} KiB) exceeds its ${BACKGROUND_BUDGET / 1024} KiB budget (AR-09)`));
          }
        });
    });
  }
}

// 目标浏览器：默认 chrome（Chrome / Edge，产出 dist/）；--env target=firefox 产出 dist-firefox/。
module.exports = (env, argv) => {
  assertEnvTargetNotEmpty(process.argv);
  const target = normalizeTarget(env && env.target);
  return {
    entry: {
      background: "./src/background/index.js",
      content: "./src/content/index.js",
      popup: "./src/ui/popup/popup.js",
      settings: "./src/ui/settings/settings.js",
      batch: "./src/ui/batch/batch.js",
      welcome: "./src/ui/welcome/welcome.js",
      preview: "./src/ui/preview/preview.js",
      ...(target === "chrome" ? { offscreen: "./src/offscreen/offscreen.js", "pdf-text": "./src/offscreen/pdf-text.js" } : {}),
    },
    output: {
      path: path.resolve(__dirname, target === "firefox" ? "dist-firefox" : "dist"),
      filename: "[name].js",
      clean: true,
    },
    module: {
      rules: [
        {
          test: /\.js$/,
          exclude: /node_modules/,
          // 目标浏览器写在 .babelrc，和 manifest.json 的最低版本一致。这里再写 options 会盖掉它，全部翻成 ES5，体积多出五成
          use: { loader: "babel-loader" },
        },
      ],
    },
    optimization: {
      // 禁用 Webpack 自动注入 process.env.NODE_ENV，改由下方 DefinePlugin 显式控制
      nodeEnv: false,
      // AR-06：不再生成 *.js.LICENSE.txt，许可证统一进 THIRD_PARTY_NOTICES.txt
      minimizer: [new TerserPlugin({ extractComments: false })],
    },
    performance: {
      hints: "warning",
      // AR-09：只排除 background.js（另有 BackgroundBudgetPlugin 预算），其余 .js 和 .css 仍受默认 244 KiB 限制
      // preview.js 带 KaTeX 和 markdown-it，同样从本地加载、只在用户打开预览时用到
      // （rp2b：CSS 恢复计入，与 webpack 默认 assetFilter 一致）
      assetFilter: (f) => /\.(js|css)$/.test(f) && f !== "background.js" && f !== "preview.js" && f !== "pdf-text.js", // pdf-text.js 带 pdf.js，只在读 PDF 时装进来
    },
    plugins: [
      new BackgroundBudgetPlugin(),
      new webpack.DefinePlugin({
        "process.env.NODE_ENV": JSON.stringify(argv.mode || "development"),
      }),
      new CopyPlugin({
        patterns: [
          {
            from: "src/manifest.json",
            to: "manifest.json",
            transform: (content) => JSON.stringify(manifestForTarget(JSON.parse(content.toString()), target), null, 2) + "\n",
          },
          { from: "src/_locales", to: "_locales" },
          { from: "src/ui/popup/popup.html", to: "popup.html" },
          { from: "src/ui/shared/popup.css", to: "popup.css" },
          { from: "src/ui/batch/batch.html", to: "batch.html" },
          { from: "src/ui/batch/batch.css", to: "batch.css" },
          { from: "src/ui/welcome/welcome.html", to: "welcome.html" },
          { from: "src/ui/preview/preview.html", to: "preview.html" },
          { from: "src/ui/shared/preview.css", to: "preview.css" },
          { from: "src/ui/shared/welcome.css", to: "welcome.css" },
          { from: "src/ui/settings/settings.html", to: "settings.html" },
          { from: "src/ui/shared/settings.css", to: "settings.css" },
          ...(target === "chrome" ? [{ from: "src/offscreen/offscreen.html", to: "offscreen.html" }] : []),
          { from: "src/ui/shared/ui.css", to: "ui.css" },
          // R3 perf：只拷扩展实际用到的资源，README 截图（paper-page.png / popup.png）不进包；
          // AR-06：icon.svg（约 200KB）也不进包，设置页 logo 改用 icon-128.png
          { from: "assets/icon-*.png", to: "assets/[name][ext]" },
        ],
      }),
      new ThirdPartyNoticesPlugin(),
      // linkedom 给每个节点建事件监听表，转换用不到，又慢又占内存
      new webpack.NormalModuleReplacementPlugin(/[\\/]event-target\.js$/, (module) => {
        if (/[\\/]linkedom[\\/]/.test(module.context)) module.request = path.resolve(__dirname, "scripts/linkedom-no-events.mjs");
      }),
    ],
    resolve: {
      extensions: [".js"],
      alias: {
        "@": path.resolve(__dirname, "src"),
        "@core": path.resolve(__dirname, "src/core"),
        "@utils": path.resolve(__dirname, "src/utils"),
        "@config": path.resolve(__dirname, "src/config"),
        "@background": path.resolve(__dirname, "src/background"),
        // linkedom 只在读 <style>.sheet 时才用它解析 CSS，转换从不读；不打进包
        "cssomnom/parse": false,
        "@pdf-core": path.resolve(__dirname, "packages/pdf-parse-core/src"),
      },
      fallback: {
        // linkedom 的可选依赖，我们不需要 canvas
        canvas: false,
      },
    },
  };
};
