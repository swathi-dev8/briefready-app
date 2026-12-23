/** Design tokens taken from the BriefReady design files. */
module.exports = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        "status-confirmed-bg": "#D6FBC6", "status-confirmed-fg": "#1A3713",
        "status-unclear-bg": "#FFEDE5", "status-unclear-fg": "#532200",
        "status-missing-bg": "#FFDAD6", "status-missing-fg": "#93000A",
        "light-primary": "#284621", "light-inverse-primary": "#ADD09F",
        "dark-primary": "#ADD09F", "dark-on-primary": "#1A3713", "dark-primary-container": "#3F5E36",
        "dark-secondary": "#FFB68E", "dark-on-secondary": "#532200",
        "dark-error": "#FFB4AB", "dark-surface": "#111411",
        "dark-surface-container-low": "#1A1C19", "dark-surface-container": "#1E201D",
        "dark-surface-container-high": "#282B28", "dark-on-surface": "#E2E3DE",
        "dark-on-surface-variant": "#C3C8BC", "dark-outline": "#8D9288", "dark-outline-variant": "#43483F",
      },
      borderRadius: { sm: "4px", DEFAULT: "6px", md: "8px", lg: "12px", full: "9999px" },
      spacing: {
        "gutter-xs": "4px", "gutter-sm": "8px", "gutter-md": "16px", "gutter-lg": "24px", "gutter-xl": "32px",
        section: "40px", "page-margin": "24px",
      },
      fontFamily: {
        display: ['"Space Grotesk"', "sans-serif"], headline: ['"Space Grotesk"', "sans-serif"],
        title: ['"Geist"', "sans-serif"], body: ['"Geist"', "sans-serif"], label: ['"Geist"', "sans-serif"],
        mono: ['"Geist Mono"', "monospace"],
      },
      fontSize: {
        "display-lg": ["36px", { lineHeight: "44px", letterSpacing: "-0.5px", fontWeight: "700" }],
        "headline-lg": ["24px", { lineHeight: "30px", letterSpacing: "-0.3px", fontWeight: "600" }],
        "headline-md": ["18px", { lineHeight: "24px", letterSpacing: "-0.2px", fontWeight: "600" }],
        "title-sm": ["15px", { lineHeight: "20px", fontWeight: "600" }],
        "body-lg": ["15px", { lineHeight: "24px", fontWeight: "400" }],
        "body-md": ["14px", { lineHeight: "20px", fontWeight: "400" }],
        "body-sm": ["13px", { lineHeight: "18px", fontWeight: "400" }],
        "label-lg": ["13px", { lineHeight: "18px", letterSpacing: "0.1px", fontWeight: "600" }],
        "label-sm": ["12px", { lineHeight: "14px", letterSpacing: "0.3px", fontWeight: "600" }],
        "mono-sm": ["12px", { lineHeight: "16px", fontWeight: "500" }],
      },
      transitionDuration: { "state-change": "100ms" },
    },
  },
  plugins: [],
};
