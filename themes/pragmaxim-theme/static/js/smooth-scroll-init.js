// Keeps the section title clear of the fixed header; matches scroll-margin-top in custom.css.
const scroll = new SmoothScroll('a[href*="#"]', { offset: 40 });

// On mobile the open menu covers the whole viewport, so following a link has to close it.
const menu = document.querySelector('.navbar-collapse');
const menuToggler = document.querySelector('.navbar-toggler');
document.querySelectorAll('.header a.nav-link').forEach(navLink => {
  navLink.addEventListener('click', () => {
    if (menu.classList.contains('show')) {
      menuToggler.click();
    }
  });
});
