/* =========================================================
   PUBLIC PAGES: HOME, BIKES, ABOUT, CONTACT
   The pages work without this file. It adds live filtering,
   the comparison, message help and motion.
========================================================= */
(() => {

    const find = (selector, root = document) => root.querySelector(selector);
    const findAll = (selector, root = document) => [...root.querySelectorAll(selector)];

    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const number = value => Math.round(value).toLocaleString("en-US");
    const rupees = value => "Rs. " + number(value);
    const plural = (count, one, many) => `${number(count)} ${count === 1 ? one : many}`;


    // =====================================================
    // STOCK FINDER
    // =====================================================
    const finder = find("[data-finder]");

    if (finder) {

        const LIMIT = 6;
        const budget = find("[data-budget]", finder);
        const budgetValue = find("[data-budget-value]", finder);
        const count = find("[data-count]", finder);
        const submits = findAll("[data-submit]");
        const list = find("[data-bikes]");
        const items = findAll("li", list);
        const noMatch = find("[data-no-match]");
        const noMatchText = find("[data-no-match-text]");

        const type = () => find("input[name=category]:checked", finder)?.value || "";
        const isType = item => !type() || item.dataset.type === type();
        const price = item => Number(item.dataset.price);

        let shown = "";

        const update = () => {

            const limit = Number(budget.value);
            const matches = items.filter(item => isType(item) && price(item) <= limit);
            const visible = matches.slice(0, LIMIT);

            budgetValue.textContent = rupees(limit);
            budget.setAttribute("aria-valuetext", rupees(limit));

            const key = matches.map(item => items.indexOf(item)).join();

            if (key === shown) return;

            shown = key;

            count.textContent =
                plural(matches.length, "bike matches", "bikes match")
                + (matches.length > LIMIT ? `. Showing the newest ${LIMIT}.` : "");

            submits.forEach(button => {
                button.textContent = matches.length > LIMIT ? "See all matches" : "Open full list";
            });

            // Remember where each bike was, so it can glide to its new place.
            const before = new Map(
                items
                    .filter(item => !item.hidden)
                    .map(item => [item, item.getBoundingClientRect()])
            );

            items.forEach(item => {
                item.hidden = !visible.includes(item);
                item.classList.remove("will-rise");
            });

            list.hidden = !matches.length;
            noMatch.hidden = Boolean(matches.length);

            if (!matches.length) {
                const next = items.filter(isType).sort((a, b) => price(a) - price(b))[0];

                noMatchText.textContent = next
                    ? `The next one is the ${next.dataset.name} at ${rupees(price(next))}.`
                    : "Nothing of this type is in stock right now.";
                noMatch.dataset.price = next ? price(next) : "";
            }

            if (calm.matches) return;

            visible.forEach(item => {
                const from = before.get(item);
                const to = item.getBoundingClientRect();

                item.getAnimations().forEach(animation => animation.cancel());

                if (!from) {
                    item.animate(
                        [{ opacity: 0, transform: "scale(.94)" }, { opacity: 1, transform: "none" }],
                        { duration: 350, easing: "ease-out" }
                    );
                } else if (from.left !== to.left || from.top !== to.top) {
                    item.animate(
                        [
                            { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` },
                            { transform: "none" }
                        ],
                        { duration: 450, easing: "cubic-bezier(.2,.8,.2,1)" }
                    );
                }
            });
        };

        find("[data-raise]").addEventListener("click", () => {
            const step = Number(budget.step);
            const target = Number(noMatch.dataset.price);

            budget.value = Math.ceil(target / step) * step;
            update();
            budget.focus();
        });

        finder.addEventListener("input", update);

        // The browser can restore old choices after the Back button.
        addEventListener("pageshow", update);
        update();
    }


    // =====================================================
    // CLOSE LOOK
    // =====================================================
    const look = find("[data-look]");

    if (look) {

        const photos = findAll(".look-stage img", look);
        const facts = findAll("[data-fact]", look);

        if (photos.length > 1) {
            const watcher = new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;

                    const index = facts.indexOf(entry.target) % photos.length;

                    photos.forEach((photo, i) => photo.classList.toggle("is-on", i === index));
                });
            }, { rootMargin: "-49% 0px -49% 0px" });

            facts.forEach(fact => watcher.observe(fact));
        }

        const figure = find("[data-number]", look);

        if (figure && !calm.matches) {
            const end = Number(figure.dataset.number);

            const watcher = new IntersectionObserver(entries => {
                if (!entries[0].isIntersecting) return;

                watcher.disconnect();

                const start = performance.now();

                const tick = now => {
                    const part = Math.min((now - start) / 1100, 1);

                    figure.textContent = number(end * (1 - (1 - part) ** 4));

                    if (part < 1) requestAnimationFrame(tick);
                };

                requestAnimationFrame(tick);
            }, { threshold: .6 });

            watcher.observe(figure);
        }
    }


    // =====================================================
    // BRANDS
    // =====================================================
    const brands = find("[data-brands]");

    if (brands) {
        const photos = findAll("[data-brand-photo]", brands);

        const show = event => {
            const link = event.target.closest("[data-brand]");

            if (!link) return;

            photos.forEach(photo =>
                photo.classList.toggle("is-on", photo.dataset.brandPhoto === link.dataset.brand)
            );
        };

        brands.addEventListener("pointerover", show);
        brands.addEventListener("focusin", show);
    }


    // =====================================================
    // COMPARE
    // =====================================================
    const compare = find("[data-compare]");

    if (compare) {

        const bikes = JSON.parse(find("[data-compare-data]", compare).textContent);
        const pick = { a: find("[data-pick=a]", compare), b: find("[data-pick=b]", compare) };
        const answer = find("[data-compare-answer]", compare);

        const show = {
            price: value => value ? rupees(value) : "Ask us",
            km: value => value ? number(value) + " km" : "Not listed",
            engine: value => value ? value + " cc" : "Not listed"
        };

        const draw = () => {

            const pair = {};

            for (const side of ["a", "b"]) {
                pair[side] = bikes.find(bike => String(bike.id) === pick[side].value);
            }

            findAll("[data-row]", compare).forEach(row => {
                const key = row.dataset.row;
                const values = [pair.a[key], pair.b[key]];
                const hasBar = ["price", "km"].includes(key) && values.every(Boolean);

                ["a", "b"].forEach((side, i) => {
                    const cell = find(`[data-side=${side}]`, row);
                    const format = show[key] || (value => value || "Not listed");

                    let text = find(".value", cell);

                    if (!text) {
                        cell.innerHTML = '<span class="value"></span><span class="bar"></span>';
                        text = find(".value", cell);
                    }

                    const bar = find(".bar", cell);

                    text.textContent = format(values[i]);
                    bar.hidden = !hasBar;
                    bar.style.transform = hasBar ? `scaleX(${values[i] / Math.max(...values)})` : "";
                    cell.classList.toggle("is-less", hasBar && values[i] < values[1 - i]);
                });
            });

            for (const side of ["a", "b"]) {
                const link = find(`[data-link=${side}]`, compare);

                link.href = `/bikes/${pair[side].id}`;
            }

            const { a, b } = pair;

            if (a.id === b.id) {
                answer.textContent = "Pick two different bikes to see how they compare.";
                return;
            }

            const cheaper = a.price && b.price && a.price !== b.price && (a.price < b.price ? a : b);
            const fresher = a.km && b.km && a.km !== b.km && (a.km < b.km ? a : b);
            const saving = `costs ${rupees(Math.abs(a.price - b.price))} less`;
            const distance = `has done ${number(Math.abs(a.km - b.km))} km less`;

            if (cheaper && cheaper === fresher) {
                answer.textContent = `The ${cheaper.name} ${saving} and ${distance}.`;
                return;
            }

            answer.textContent = [
                cheaper && `The ${cheaper.name} ${saving}.`,
                fresher && `The ${fresher.name} ${distance}.`
            ].filter(Boolean).join(" ") || "The price and kilometres are the same or not listed.";
        };

        pick.b.selectedIndex = 1;
        compare.hidden = false;
        compare.addEventListener("change", draw);
        addEventListener("pageshow", draw);
        draw();
    }


    // =====================================================
    // SELL OR EXCHANGE: DRAFT THE MESSAGE
    // =====================================================
    const sell = find("[data-sell]");

    if (sell) {

        const message = find("[data-message]", sell);
        const exchange = find("[data-exchange]", sell);
        const wanted = exchange && find("select", exchange);
        const own = name => find(`[data-own=${name}]`, sell).value.trim();

        // Stop writing as soon as the visitor edits the text.
        let draft = message.value;

        const write = event => {

            if (event && event.target === message) return;

            const swap = find("[data-deal]:checked", sell).value === "exchange";

            if (exchange) {
                exchange.hidden = !swap;
                wanted.disabled = !swap;
            }

            if (message.value !== draft) return;

            const bike = own("bike");

            if (!bike) {
                message.value = draft = "";
                return;
            }

            const details = [
                own("year") && `year ${own("year")}`,
                own("km") && `${own("km")} km`
            ].filter(Boolean).join(", ");

            const target = swap && wanted && wanted.value
                ? ` for the ${wanted.selectedOptions[0].textContent.trim()}`
                : "";

            draft =
                `I want to ${swap ? "exchange" : "sell"} my ${bike}`
                + (details ? ` (${details})` : "")
                + `${target}. Please call me.`;

            message.value = draft;
        };

        sell.addEventListener("input", write);

        // "Exchange" links on other pages open the form with that choice.
        if (new URLSearchParams(location.search).get("deal") === "exchange") {
            find("[data-deal][value=exchange]", sell).checked = true;
        }

        write();
    }


    // =====================================================
    // FLICK THROUGH PHOTOS
    // Move the mouse across a photo to see the others.
    // =====================================================
    document.addEventListener("pointermove", event => {

        const photo = event.pointerType === "mouse" && event.target.closest?.("[data-flick]");

        if (!photo) return;

        const box = photo.getBoundingClientRect();
        const marks = findAll(".flick-marks span", photo);
        const part = (event.clientX - box.left) / box.width;
        const mark = marks[Math.max(0, Math.min(marks.length - 1, Math.floor(part * marks.length)))];

        if (mark.classList.contains("is-on")) return;

        marks.forEach(other => other.classList.toggle("is-on", other === mark));
        find("img", photo).src = mark.dataset.src;
    });


    // =====================================================
    // CATALOGUE: LIVE RESULTS
    // The server does the filtering. Only the result list
    // is replaced, and the address stays shareable.
    // =====================================================
    const catalogue = find("[data-catalogue]");

    if (catalogue) {

        const form = find("[data-filters]", catalogue);
        const toggle = find("[data-filters-toggle]", form);
        const problem = find("[data-filters-problem]", form);
        const results = () => find("[data-results]", catalogue);

        let request = null;
        let timer = 0;

        const nameBikes = root => findAll("[data-bike-list] li", root).forEach(item => {
            item.style.viewTransitionName = `bike-${item.dataset.id}`;
        });

        const address = () => {
            const query = new URLSearchParams(
                [...new FormData(form)].filter(([, value]) => value.trim())
            ).toString();

            return form.getAttribute("action") + (query ? `?${query}` : "");
        };

        const load = async () => {

            const low = Number(form.elements.min_price.value);
            const high = Number(form.elements.max_price.value);

            problem.hidden = !(low && high && low > high);
            problem.textContent = problem.hidden ? "" : "“Price from” is higher than “Price to”.";

            if (!problem.hidden) return;

            request?.abort();

            const mine = request = new AbortController();
            const url = address();

            results().classList.add("is-loading");

            try {
                const response = await fetch(url, { signal: mine.signal });

                if (!response.ok) throw new Error(response.status);

                const page = new DOMParser().parseFromString(await response.text(), "text/html");
                const fresh = document.importNode(find("[data-results]", page), true);

                const swap = () => {
                    results().replaceWith(fresh);
                    nameBikes(fresh);
                };

                history.replaceState(null, "", url);

                if (document.startViewTransition && !calm.matches) {
                    nameBikes(results());
                    document.startViewTransition(swap);
                } else {
                    swap();
                }
            } catch (error) {
                // Fall back to a normal page load.
                if (error.name !== "AbortError") location.assign(url);
            }
        };

        const later = wait => {
            clearTimeout(timer);
            timer = setTimeout(load, wait);
        };

        form.addEventListener("input", event =>
            later(event.target.matches("[type=search], [type=number]") ? 400 : 0)
        );

        form.addEventListener("submit", event => {
            event.preventDefault();
            later(0);
        });

        toggle.addEventListener("click", () =>
            toggle.setAttribute("aria-expanded", String(form.classList.toggle("is-open")))
        );

        // Remove one filter without leaving the page.
        catalogue.addEventListener("click", event => {
            const chip = event.target.closest("[data-clear]");

            if (!chip || event.metaKey || event.ctrlKey || event.shiftKey) return;

            event.preventDefault();

            const field = form.elements[chip.dataset.clear];

            field.value = "";
            later(0);
            field.focus({ preventScroll: true });
        });
    }


    // =====================================================
    // CONTACT FORM
    // =====================================================
    const contact = find("[data-contact]");

    if (contact) {

        const select = find("[data-bike-select]", contact);
        const text = find("textarea", contact);

        if (select) {

            const card = find("[data-bike-pick]", contact);
            const photo = find("[data-pick-photo]", card);

            const show = () => {
                const { name, price, photo: src } = select.selectedOptions[0].dataset;

                card.hidden = !select.value;

                if (!select.value) return;

                find("[data-pick-name]", card).textContent = name;
                find("[data-pick-price]", card).textContent = price;
                find("[data-pick-none]", card).hidden = Boolean(src);
                photo.hidden = !src;

                if (src) photo.src = src;
            };

            select.addEventListener("change", show);
            addEventListener("pageshow", show);
        }

        contact.addEventListener("click", event => {
            const starter = event.target.closest("[data-starter]");

            if (!starter) return;

            const line = starter.textContent.trim();

            if (!text.value.includes(line)) {
                text.value = [text.value.trim(), line].filter(Boolean).join(" ");
            }

            text.focus();
        });
    }


    // =====================================================
    // RISE INTO VIEW
    // =====================================================
    if (!calm.matches) {

        const targets = findAll(
            ".bikes li, .brand-list li, .sell-intro, .about-text, .visit-text, .service, .listing-text"
        ).filter(item => item.getBoundingClientRect().top > innerHeight);

        const watcher = new IntersectionObserver(entries => {
            entries
                .filter(entry => entry.isIntersecting)
                .forEach((entry, i) => {
                    watcher.unobserve(entry.target);
                    entry.target.style.transitionDelay = `${i * 70}ms`;
                    entry.target.classList.add("has-risen");
                    entry.target.classList.remove("will-rise");

                    setTimeout(() => {
                        entry.target.classList.remove("has-risen");
                        entry.target.style.transitionDelay = "";
                    }, 900 + i * 70);
                });
        }, { rootMargin: "0px 0px 0px 0px" });

        targets.forEach(item => {
            item.classList.add("will-rise");
            watcher.observe(item);
        });
    }


    // =====================================================
    // PHONE ACTION BAR
    // Shown between the opening and the sell form.
    // =====================================================
    const quick = find("[data-quick]");
    const opening = find("[data-opening]");
    const sellSection = find("#sell");

    if (quick && opening && sellSection) {

        const place = () => {
            const past = opening.getBoundingClientRect().bottom < 0;
            const before = sellSection.getBoundingClientRect().top > innerHeight;

            quick.classList.toggle("is-on", past && before);
        };

        addEventListener("scroll", place, { passive: true });
        addEventListener("resize", place);
        place();
    }

})();
