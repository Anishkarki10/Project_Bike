/* =========================================================
   PUBLIC HEADER: PHONE MENU, MOVING BAR, SCROLL LINE
========================================================= */
(() => {

    const header = document.querySelector("[data-site-header]");

    if (!header) return;


    // =====================================================
    // PHONE MENU
    // =====================================================
    const menu = document.querySelector("[data-menu]");

    document.querySelector("[data-menu-open]").addEventListener("click", () => menu.showModal());
    document.querySelector("[data-menu-close]").addEventListener("click", () => menu.close());

    // A link to a section of this page does not reload it. The page
    // cannot scroll while the menu is open, so close it first.
    menu.addEventListener("click", event => {

        const link = event.target.closest("a");

        if (!link) return;

        menu.close();

        const section = link.hash
            && link.pathname === location.pathname
            && document.querySelector(link.hash);

        if (!section) return;

        event.preventDefault();
        history.pushState(null, "", link.hash);
        requestAnimationFrame(() => section.scrollIntoView());
    });

    matchMedia("(min-width: 1061px)").addEventListener("change", event => {
        if (event.matches && menu.open) menu.close();
    });


    // =====================================================
    // MOVING BAR UNDER THE LINKS
    // =====================================================
    const nav = document.querySelector("[data-site-nav]");
    const mark = document.querySelector("[data-site-mark]");
    const current = nav.querySelector("[aria-current]");

    const moveTo = link => {
        mark.classList.toggle("is-on", Boolean(link));

        if (link) {
            mark.style.transform = `translateX(${link.offsetLeft}px) scaleX(${link.offsetWidth})`;
        }
    };

    const rest = () => moveTo(current);

    nav.classList.add("has-mark");
    rest();

    // Place it first, then let it glide.
    requestAnimationFrame(() => requestAnimationFrame(() => mark.classList.add("is-ready")));

    nav.addEventListener("pointerover", event => {
        const link = event.target.closest("a");

        if (link) moveTo(link);
    });

    nav.addEventListener("focusin", event => moveTo(event.target.closest("a")));
    nav.addEventListener("pointerleave", rest);
    nav.addEventListener("focusout", rest);
    addEventListener("resize", rest);
    document.fonts?.ready.then(rest);


    // =====================================================
    // LINE UNDER THE HEADER AFTER SCROLLING
    // =====================================================
    const stick = () => header.classList.toggle("is-stuck", scrollY > 4);

    addEventListener("scroll", stick, { passive: true });
    stick();

})();
