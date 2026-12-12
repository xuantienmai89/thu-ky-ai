// Build lại CSS sau khi sửa giao diện:
//   npx tailwindcss@3 -c tools/tailwind.config.js -i tools/tailwind.input.css -o css/app.css --minify
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './js/*.js'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'sans-serif'] },
      colors: { emerald: { 850: '#064E3B', 950: '#022C22' } }
    }
  }
};
