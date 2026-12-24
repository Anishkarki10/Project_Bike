import re

from xml.sax.saxutils import escape

from flask import (
    render_template,
    request,
    redirect,
    url_for,
    flash,
    Response
)

from app.models.bike import Bike
from app.models.inquiry import Inquiry
from app.models.settings import Settings


class PublicController:

    # =========================================================
    # INITIALIZE MODELS
    # =========================================================
    def __init__(self):

        self.bike_model = Bike()
        self.inquiry_model = Inquiry()
        self.settings_model = Settings()

    # =========================================================
    # COMMON TEMPLATE DATA
    # =========================================================
    def _common(self):

        return {
            "settings":
                self.settings_model.get()
        }

    # =========================================================
    # CLEAN TEXT
    # =========================================================
    def _clean_text(
        self,
        value,
        max_length,
        required=False
    ):

        value = (
            value
            or ""
        ).strip()

        if (
            required
            and not value
        ):
            return None

        if len(value) > max_length:
            return None

        # -----------------------------------------------------
        # Reject control characters except:
        #
        # tab
        # newline
        # carriage return
        # -----------------------------------------------------
        for char in value:

            if (
                ord(char) < 32
                and char not in {
                    "\t",
                    "\n",
                    "\r"
                }
            ):
                return None

        return value

    # =========================================================
    # VALIDATE PHONE
    # =========================================================
    def _valid_phone(
        self,
        value
    ):

        value = (
            value
            or ""
        ).strip()

        if not value:
            return None

        if len(value) > 40:
            return None

        # -----------------------------------------------------
        # Allows examples:
        #
        # 9860541990
        # +9779860541990
        # +977 9860541990
        # 01-1234567
        # -----------------------------------------------------
        if not re.fullmatch(
            r"[0-9+\-\s()]{7,40}",
            value
        ):
            return None

        digits = re.sub(
            r"\D",
            "",
            value
        )

        if not (
            7
            <= len(digits)
            <= 15
        ):
            return None

        return value

    # =========================================================
    # VALIDATE EMAIL
    # =========================================================
    def _valid_email(
        self,
        value
    ):

        value = (
            value
            or ""
        ).strip().lower()

        # Email is optional.
        if not value:
            return None

        if len(value) > 150:
            return None

        if not re.fullmatch(
            r"[^@\s]+@[^@\s]+\.[^@\s]+",
            value
        ):
            return None

        return value

    # =========================================================
    # VALIDATE PRICE FILTER
    # =========================================================
    def _price_filter(
        self,
        value
    ):

        value = (
            value
            or ""
        ).strip()

        if not value:
            return None

        try:

            number = float(
                value
            )

        except (
            TypeError,
            ValueError
        ):

            return None

        if (
            number < 0
            or number > 100_000_000
        ):
            return None

        return number

    # =========================================================
    # HOME
    # =========================================================
    def home(self):

        data = self._common()

        stock = (
            self.bike_model
            .get_all(
                status="available"
            )
        )

        close_look = (
            self._lowest_km_bike(
                stock
            )
        )

        if close_look:

            close_look["images"] = (
                self.bike_model
                .get_images(
                    close_look["id"]
                )
            )

        data.update({

            "bikes":
                stock,

            "close_look":
                close_look,

            "brand_groups":
                self._brand_groups(
                    stock
                ),

            "compare_bikes":
                self._compare_data(
                    stock
                )
        })

        return render_template(
            "public/home.html",
            **data
        )

    # =========================================================
    # LOWEST KILOMETRE BIKE
    # =========================================================
    def _lowest_km_bike(
        self,
        stock
    ):

        # -----------------------------------------------------
        # Zero usually means the distance was not entered.
        # -----------------------------------------------------
        with_distance = [
            bike
            for bike in stock
            if bike.get("km_travelled")
        ]

        if not with_distance:
            return None

        return min(
            with_distance,
            key=lambda bike:
                bike["km_travelled"]
        )

    # =========================================================
    # BRANDS IN STOCK
    # =========================================================
    def _brand_groups(
        self,
        stock
    ):

        groups = {}

        for bike in stock:

            brand = (
                bike.get("brand")
                or ""
            ).strip()

            if not brand:
                continue

            group = groups.setdefault(
                brand.lower(),
                {
                    "name": brand,
                    "count": 0,
                    "bike": bike
                }
            )

            group["count"] += 1

            if (
                not group["bike"].get("cover_image")
                and bike.get("cover_image")
            ):
                group["bike"] = bike

        return sorted(
            groups.values(),
            key=lambda group: (
                -group["count"],
                group["name"].lower()
            )
        )

    # =========================================================
    # COMPARISON DATA
    #
    # This is sent to the browser as JSON. List public fields
    # one by one. Never pass whole rows: they hold the
    # purchase price and expenses.
    # =========================================================
    def _compare_data(
        self,
        stock
    ):

        return [
            {
                "id": bike["id"],
                "name": bike["name"],
                "price": float(
                    bike.get("price")
                    or 0
                ),
                "km": bike.get("km_travelled") or 0,
                "year": bike.get("year"),
                "engine": bike.get("engine_cc"),
                "owners": bike.get("owners"),
                "transmission": bike.get("transmission") or "",
                "condition": bike.get("condition_text") or ""
            }
            for bike in stock
        ]

    # =========================================================
    # AVAILABLE BIKES
    # =========================================================
    def bikes(self):

        # -----------------------------------------------------
        # Public visitors can only browse available inventory.
        # -----------------------------------------------------
        status = "available"

        search = self._clean_text(
            request.args.get(
                "search",
                ""
            ),
            max_length=100
        )

        brand = self._clean_text(
            request.args.get(
                "brand",
                ""
            ),
            max_length=100
        )

        category = (
            request.args.get(
                "category",
                ""
            )
            .strip()
            .lower()
        )

        # -----------------------------------------------------
        # CATEGORY WHITELIST
        # -----------------------------------------------------
        if category not in {
            "",
            "motorcycle",
            "scooter"
        }:

            category = ""

        # -----------------------------------------------------
        # PRICE FILTERS
        # -----------------------------------------------------
        min_price = (
            self._price_filter(
                request.args.get(
                    "min_price"
                )
            )
        )

        max_price = (
            self._price_filter(
                request.args.get(
                    "max_price"
                )
            )
        )

        # -----------------------------------------------------
        # INVALID PRICE RANGE
        # -----------------------------------------------------
        if (
            min_price is not None
            and max_price is not None
            and min_price > max_price
        ):

            min_price = None
            max_price = None

        filters = {

            "search":
                search or None,

            "brand":
                brand or None,

            "category":
                category or None,

            "status":
                status,

            "min_price":
                min_price,

            "max_price":
                max_price
        }

        rows = (
            self.bike_model
            .get_all(
                **filters
            )
        )

        # -----------------------------------------------------
        # SORT WHITELIST
        #
        # get_all() already returns the newest bike first.
        # Bikes without a distance go last in the km list.
        # -----------------------------------------------------
        sort_keys = {

            "price_low":
                lambda bike:
                    bike["price"],

            "price_high":
                lambda bike:
                    -bike["price"],

            "km_low":
                lambda bike: (
                    not bike["km_travelled"],
                    bike["km_travelled"]
                )
        }

        sort = (
            request.args.get(
                "sort",
                ""
            )
        )

        if sort not in sort_keys:
            sort = ""

        if sort:
            rows = sorted(
                rows,
                key=sort_keys[sort]
            )

        # -----------------------------------------------------
        # LOAD GALLERY IMAGES
        # -----------------------------------------------------
        for bike in rows:

            bike["images"] = (
                self.bike_model
                .get_images(
                    bike["id"]
                )
            )

        data = self._common()

        data.update({

            "bikes":
                rows,

            # Only brands that are in stock now.
            "brand_groups":
                self._brand_groups(
                    self.bike_model
                    .get_all(
                        status=status
                    )
                ),

            "chips":
                self._filter_chips(
                    filters,
                    sort
                ),

            "filters":
                filters,

            "sort":
                sort
        })

        return render_template(
            "public/bikes.html",
            **data
        )

    # =========================================================
    # ACTIVE FILTER CHIPS
    #
    # Each chip links to the same list without that filter.
    # =========================================================
    def _filter_chips(
        self,
        filters,
        sort
    ):

        active = {
            field: filters[field]
            for field in (
                "search",
                "brand",
                "category",
                "min_price",
                "max_price"
            )
            if filters[field]
        }

        for field in (
            "min_price",
            "max_price"
        ):
            if field in active:
                active[field] = (
                    f"{active[field]:.0f}"
                )

        chips = []

        for field, value in active.items():

            label = value

            if field == "min_price":
                label = f"From Rs. {int(value):,}"

            if field == "max_price":
                label = f"Up to Rs. {int(value):,}"

            args = {
                name: other
                for name, other in active.items()
                if name != field
            }

            if sort:
                args["sort"] = sort

            chips.append({
                "field": field,
                "label": label,
                "args": args
            })

        return chips

    # =========================================================
    # BIKE DETAILS
    # =========================================================
    def bike_detail(
        self,
        bike_id
    ):

        bike = (
            self.bike_model
            .find_by_id(
                bike_id
            )
        )

        if not bike:

            return render_template(
                "notfound.html"
            ), 404

        # -----------------------------------------------------
        # Never expose draft inventory publicly.
        #
        # Sold bikes remain publicly viewable.
        # -----------------------------------------------------
        if (
            bike.get(
                "status"
            )
            == "draft"
        ):

            return render_template(
                "notfound.html"
            ), 404

        # -----------------------------------------------------
        # LOAD BIKE IMAGES
        # -----------------------------------------------------
        bike["images"] = (
            self.bike_model
            .get_images(
                bike_id
            )
        )

        cover_image = (
            bike.get(
                "cover_image"
            )
        )

        # -----------------------------------------------------
        # PUT COVER IMAGE FIRST
        # -----------------------------------------------------
        if (
            cover_image
            and cover_image
            not in bike["images"]
        ):

            bike["images"].insert(
                0,
                cover_image
            )

        # -----------------------------------------------------
        # FALLBACK TO COVER IMAGE
        # -----------------------------------------------------
        if not bike["images"]:

            bike["images"] = (
                [cover_image]
                if cover_image
                else []
            )

        # -----------------------------------------------------
        # FEATURE LIST
        # -----------------------------------------------------
        bike["feature_list"] = [

            feature.strip()

            for feature in (
                bike.get(
                    "features"
                )
                or ""
            ).split(",")

            if feature.strip()
        ]

        data = self._common()

        data["bike"] = bike

        return render_template(
            "public/bike_detail.html",
            **data
        )

    # =========================================================
    # ABOUT
    # =========================================================
    def about(self):

        data = self._common()

        stock = (
            self.bike_model
            .get_all(
                status="available"
            )
        )

        # Show a real listing, with a photo if there is one.
        data["example"] = next(
            (
                bike
                for bike in stock
                if bike.get("cover_image")
            ),
            stock[0] if stock else None
        )

        return render_template(
            "public/about.html",
            **data
        )

    # =========================================================
    # CONTACT
    # =========================================================
    def contact(self):

        data = self._common()

        data["bikes"] = (
            self.bike_model
            .get_all(
                status="available"
            )
        )

        return render_template(
            "public/contact.html",
            **data
        )

    # =========================================================
    # SUBMIT INQUIRY
    # =========================================================
    def submit_inquiry(self):

        # -----------------------------------------------------
        # NAME
        # -----------------------------------------------------
        name = self._clean_text(
            request.form.get(
                "name"
            ),
            max_length=120,
            required=True
        )

        if not name:

            flash(
                "Please enter a valid name.",
                "danger"
            )

            return redirect(
                request.referrer
                or url_for(
                    "public.contact"
                )
            )

        # -----------------------------------------------------
        # PHONE
        # -----------------------------------------------------
        phone = self._valid_phone(
            request.form.get(
                "phone"
            )
        )

        if not phone:

            flash(
                "Please enter a valid phone number.",
                "danger"
            )

            return redirect(
                request.referrer
                or url_for(
                    "public.contact"
                )
            )

        # -----------------------------------------------------
        # EMAIL
        # -----------------------------------------------------
        email_raw = (
            request.form.get(
                "email",
                ""
            )
            .strip()
        )

        email = (
            self._valid_email(
                email_raw
            )
        )

        if (
            email_raw
            and email is None
        ):

            flash(
                "Please enter a valid email address.",
                "danger"
            )

            return redirect(
                request.referrer
                or url_for(
                    "public.contact"
                )
            )

        # -----------------------------------------------------
        # MESSAGE
        # -----------------------------------------------------
        message = self._clean_text(
            request.form.get(
                "message"
            ),
            max_length=2000,
            required=True
        )

        if not message:

            flash(
                "Please enter a valid message.",
                "danger"
            )

            return redirect(
                request.referrer
                or url_for(
                    "public.contact"
                )
            )

        meaningful_message = re.sub(
            r"\s+",
            "",
            message
        )

        if len(
            meaningful_message
        ) < 3:

            flash(
                "Please enter a more detailed message.",
                "danger"
            )

            return redirect(
                request.referrer
                or url_for(
                    "public.contact"
                )
            )

        # -----------------------------------------------------
        # BIKE
        #
        # Never trust the bike name supplied by the browser.
        # -----------------------------------------------------
        bike_id_raw = (
            request.form.get(
                "bike_id",
                ""
            )
            .strip()
        )

        bike_id = None
        bike_name = None

        if bike_id_raw:

            try:

                bike_id = int(
                    bike_id_raw
                )

            except (
                TypeError,
                ValueError
            ):

                flash(
                    "Invalid bike selection.",
                    "danger"
                )

                return redirect(
                    url_for(
                        "public.contact"
                    )
                )

            if bike_id <= 0:

                flash(
                    "Invalid bike selection.",
                    "danger"
                )

                return redirect(
                    url_for(
                        "public.contact"
                    )
                )

            bike = (
                self.bike_model
                .find_by_id(
                    bike_id
                )
            )

            if not bike:

                flash(
                    "The selected bike does not exist.",
                    "danger"
                )

                return redirect(
                    url_for(
                        "public.contact"
                    )
                )

            # -------------------------------------------------
            # INQUIRIES ONLY FOR AVAILABLE BIKES
            # -------------------------------------------------
            if (
                bike.get(
                    "status"
                )
                != "available"
            ):

                flash(
                    "This bike is no longer available.",
                    "danger"
                )

                return redirect(
                    url_for(
                        "public.bikes"
                    )
                )

            # -------------------------------------------------
            # TRUSTED DATABASE VALUE
            # -------------------------------------------------
            bike_name = (
                bike.get(
                    "name"
                )
            )

        # -----------------------------------------------------
        # STORE INQUIRY
        # -----------------------------------------------------
        self.inquiry_model.create({

            "name":
                name,

            "phone":
                phone,

            "email":
                email,

            "bike_id":
                bike_id,

            "bike_interested":
                bike_name,

            "message":
                message
        })

        flash(
            "Thanks! Your inquiry has been sent to Supa Auto Link.",
            "success"
        )

        # -----------------------------------------------------
        # REDIRECT
        # -----------------------------------------------------
        if bike_id:

            return redirect(
                url_for(
                    "public.bike_detail",
                    bike_id=bike_id
                )
            )

        return redirect(
            url_for(
                "public.contact"
            )
        )

    # =========================================================
    # ROBOTS.TXT
    # =========================================================
    def robots_txt(self):

        sitemap_url = url_for(
            "public.sitemap_xml",
            _external=True
        )

        content = (
            "User-agent: *\n"
            "Allow: /\n"
            "Disallow: /admin\n"
            "\n"
            f"Sitemap: {sitemap_url}\n"
        )

        return Response(
            content,
            content_type=(
                "text/plain; "
                "charset=utf-8"
            )
        )

    # =========================================================
    # SITEMAP.XML
    # =========================================================
    def sitemap_xml(self):

        # -----------------------------------------------------
        # STATIC PUBLIC PAGES
        # -----------------------------------------------------
        urls = [
            {
                "loc":
                    url_for(
                        "public.home",
                        _external=True
                    ),

                "changefreq":
                    "daily",

                "priority":
                    "1.0"
            },

            {
                "loc":
                    url_for(
                        "public.bikes",
                        _external=True
                    ),

                "changefreq":
                    "daily",

                "priority":
                    "0.9"
            },

            {
                "loc":
                    url_for(
                        "public.about",
                        _external=True
                    ),

                "changefreq":
                    "monthly",

                "priority":
                    "0.6"
            },

            {
                "loc":
                    url_for(
                        "public.contact",
                        _external=True
                    ),

                "changefreq":
                    "monthly",

                "priority":
                    "0.6"
            }
        ]

        # -----------------------------------------------------
        # AVAILABLE BIKE DETAIL PAGES
        # -----------------------------------------------------
        bikes = (
            self.bike_model
            .get_all(
                status="available"
            )
        )

        for bike in bikes:

            urls.append({

                "loc":
                    url_for(
                        "public.bike_detail",
                        bike_id=(
                            bike["id"]
                        ),
                        _external=True
                    ),

                "changefreq":
                    "weekly",

                "priority":
                    "0.8"
            })

        # -----------------------------------------------------
        # XML START
        # -----------------------------------------------------
        xml = [
            '<?xml version="1.0" encoding="UTF-8"?>',

            (
                '<urlset '
                'xmlns="http://www.sitemaps.org/'
                'schemas/sitemap/0.9">'
            )
        ]

        # -----------------------------------------------------
        # XML URL ENTRIES
        # -----------------------------------------------------
        for item in urls:

            safe_url = escape(
                item["loc"]
            )

            xml.extend([
                "    <url>",

                (
                    "        <loc>"
                    f"{safe_url}"
                    "</loc>"
                ),

                (
                    "        <changefreq>"
                    f"{item['changefreq']}"
                    "</changefreq>"
                ),

                (
                    "        <priority>"
                    f"{item['priority']}"
                    "</priority>"
                ),

                "    </url>"
            ])

        # -----------------------------------------------------
        # XML END
        # -----------------------------------------------------
        xml.append(
            "</urlset>"
        )

        return Response(
            "\n".join(
                xml
            ),
            content_type=(
                "application/xml; "
                "charset=utf-8"
            )
        )