// Empty PostCSS config: stops postcss-load-config from walking up the
// directory tree and picking up stray configs outside the project.
// Tailwind CSS v4 is handled by @tailwindcss/vite; Vite's Lightning CSS
// build handles vendor prefixing, so no PostCSS plugins are needed.
/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {},
}

export default config
