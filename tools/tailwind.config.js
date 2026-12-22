// Build lại CSS sau khi sửa giao diện:
//   npx tailwindcss@3 -c tools/tailwind.config.js -i tools/tailwind.input.css -o css/app.css --minify
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './js/*.js'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'sans-serif'] },
      // Màu chủ đạo: xanh nước biển. Tên lớp vẫn là "emerald"/"teal", chỉ đổi mã màu ở đây.
      colors: {
        emerald: { 50: '#EFF8FF', 100: '#DBEEFE', 200: '#B9DEFC', 300: '#85C6F8', 400: '#4BA6EF', 500: '#1F86DB', 600: '#136BBA', 700: '#115696', 800: '#114A7D', 850: '#0B4A7A', 900: '#123F69', 950: '#062A47' },
        teal: { 50: '#EEFAFF', 100: '#D8F2FE', 300: '#7FD0F5', 800: '#125A80', 950: '#07314A' }
      }
    }
  }
};
