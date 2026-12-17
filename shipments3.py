import json
import sqlite3
from contextlib import closing
from datetime import date, datetime, timedelta

import streamlit as st

DB = "shipments.db"
CARTO_KEY = "cb1_5rlb_1_8f128c0b396895e91c7c8139"  # map background key
STATUSES = ["Created", "Dispatched", "In transit", "Delayed", "Out for delivery", "Delivered"]
CITIES = {  # name: (latitude, longitude)
    "Ahmedabad": (23.02, 72.57), "Bengaluru": (12.97, 77.59), "Bhopal": (23.26, 77.41),
    "Chennai": (13.08, 80.27), "Coimbatore": (11.02, 76.96), "Delhi": (28.61, 77.21),
    "Hyderabad": (17.39, 78.49), "Jaipur": (26.91, 75.79), "Kochi": (9.93, 76.27),
    "Kolkata": (22.57, 88.36), "Lucknow": (26.85, 80.95), "Mumbai": (19.08, 72.88),
    "Nagpur": (21.15, 79.09), "Pune": (18.52, 73.86), "Visakhapatnam": (17.69, 83.22),
}
COLORS = {
    "Created": [128, 128, 128], "Dispatched": [130, 80, 200], "In transit": [30, 110, 220],
    "Delayed": [220, 40, 40], "Out for delivery": [240, 150, 0], "Delivered": [30, 160, 70],
}


LEAFLET_PAGE = """
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>body { margin: 0 } #map { height: __HEIGHT__px }</style>
<div id="map"></div>
<script>
const data = __DATA__;
const map = L.map("map").setView([21, 79], 4);
L.tileLayer("https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?key=__KEY__", {
    attribution: "&copy; OpenStreetMap contributors &copy; CARTO"
}).addTo(map);
data.lines.forEach(l => L.polyline(l.path, {color: l.color, weight: 3}).addTo(map));
data.points.forEach(p => L.circleMarker(p.at, {color: p.color, fillOpacity: 0.9, radius: 8})
    .bindTooltip(p.tip, {permanent: !!p.label, direction: "top"}).addTo(map));
// The map may start inside a hidden tab, so fit it again once it has a size
new ResizeObserver(() => {
    map.invalidateSize();
    if (data.points.length && document.getElementById("map").offsetWidth) {
        const spots = data.points.map(p => p.at).concat(data.lines.flatMap(l => l.path));
        map.fitBounds(spots, {padding: [50, 50], maxZoom: 7});
    }
}).observe(document.getElementById("map"));
</script>
"""


def query(sql, args=()):
    with closing(sqlite3.connect(DB)) as conn:
        conn.row_factory = sqlite3.Row
        return [dict(r) for r in conn.execute(sql, args)]


def init_db():
    with closing(sqlite3.connect(DB)) as conn:
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS shipments (
            id INTEGER PRIMARY KEY,
            paper_type TEXT, reams INTEGER,
            origin TEXT, destination TEXT,
            eta TEXT, status TEXT
        );
        CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY,
            shipment_id INTEGER REFERENCES shipments(id),
            status TEXT, location TEXT, at TEXT
        );
        """)


def add_event(conn, shipment_id, status, location):
    conn.execute(
        "INSERT INTO events (shipment_id, status, location, at) VALUES (?, ?, ?, ?)",
        (shipment_id, status, location, datetime.now().isoformat(sep=" ", timespec="seconds")),
    )


def create_shipment(paper_type, reams, origin, destination, eta):
    with closing(sqlite3.connect(DB)) as conn, conn:
        cur = conn.execute(
            "INSERT INTO shipments (paper_type, reams, origin, destination, eta, status) "
            "VALUES (?, ?, ?, ?, ?, 'Created')",
            (paper_type, reams, origin, destination, eta.isoformat()),
        )
        add_event(conn, cur.lastrowid, "Created", origin)
        return cur.lastrowid


def update_status(shipment_id, status, location):
    """Returns False if the shipment was already delivered."""
    with closing(sqlite3.connect(DB)) as conn, conn:
        cur = conn.execute(
            "UPDATE shipments SET status = ? WHERE id = ? AND status != 'Delivered'",
            (status, shipment_id),
        )
        if cur.rowcount:
            add_event(conn, shipment_id, status, location)
        return cur.rowcount == 1


def leaflet_map(points, lines, height=450):
    """Draws markers and lines with Leaflet. Positions are (latitude, longitude)."""
    data = json.dumps({"points": points, "lines": lines})
    st.iframe(LEAFLET_PAGE.replace("__DATA__", data).replace("__HEIGHT__", str(height)).replace("__KEY__", CARTO_KEY),
              height=height)


def rgb(color):
    return "rgb({},{},{})".format(*color)


def draw_map(shipments):
    """Marker = last reported city. Line = route still to cover."""
    points, lines, unmapped = [], [], []
    for s in shipments:
        here, there = CITIES.get(s["location"]), CITIES.get(s["destination"])
        if not here or not there:
            unmapped.append(f"PS-{s['id']:04d}")
            continue
        # Small offset so shipments in the same city don't hide each other
        position = [here[0] + (s["id"] // 5 % 5) * 0.15, here[1] + (s["id"] % 5) * 0.15]
        color = rgb(COLORS[s["status"]])
        tip = f"PS-{s['id']:04d}: {s['status']} at {s['location']}, going to {s['destination']}"
        points.append({"at": position, "color": color, "tip": tip})
        if s["status"] != "Delivered":
            lines.append({"path": [position, there], "color": color})

    leaflet_map(points, lines)
    st.caption("Grey: created | Purple: dispatched | Blue: in transit | "
               "Red: delayed | Orange: out for delivery | Green: delivered")
    if unmapped:
        st.caption(f"Not on map (unknown city): {', '.join(unmapped)}")


def preview_map(origin, destination):
    """Shows the chosen origin and/or destination, with a line between them."""
    points = [
        {"at": CITIES[city], "color": rgb(color), "tip": f"{role}: {city}", "label": True}
        for role, city, color in [("From", origin, COLORS["Delivered"]),
                                  ("To", destination, COLORS["Delayed"])]
        if city
    ]
    if not points:
        return
    lines = []
    if len(points) == 2:
        lines.append({"path": [p["at"] for p in points], "color": rgb(COLORS["In transit"])})
    leaflet_map(points, lines, height=380)


def label(s):
    return f"PS-{s['id']:04d} | {s['paper_type']} to {s['destination']}"


@st.fragment(run_every="3s")  # re-reads the database every 3 seconds
def live_dashboard():
    shipments = query("""
        SELECT s.*, (SELECT location FROM events WHERE shipment_id = s.id
                     ORDER BY id DESC LIMIT 1) AS location
        FROM shipments s ORDER BY s.id DESC
    """)
    if not shipments:
        st.info("No shipments yet. Create one in the New shipment tab.")
        return

    today = date.today().isoformat()
    active = [s for s in shipments if s["status"] != "Delivered"]
    late = [s for s in active if s["status"] == "Delayed" or s["eta"] < today]

    c1, c2, c3 = st.columns(3)
    c1.metric("Active", len(active))
    c2.metric("Delayed or overdue", len(late))
    c3.metric("Delivered", len(shipments) - len(active))
    for s in late:
        st.warning(f"{label(s)}: {s['status']}, ETA {s['eta']}")

    draw_map(shipments)

    st.dataframe(
        [{"Tracking ID": f"PS-{s['id']:04d}", "Paper": s["paper_type"], "Reams": s["reams"],
          "From": s["origin"], "To": s["destination"], "Now at": s["location"], "ETA": s["eta"], "Status": s["status"]}
         for s in shipments],
        hide_index=True,
    )

    st.subheader("Tracking history")
    by_id = {s["id"]: s for s in shipments}
    chosen = st.selectbox("Shipment", list(by_id), format_func=lambda i: label(by_id[i]))
    for e in query("SELECT * FROM events WHERE shipment_id = ? ORDER BY id DESC", (chosen,)):
        st.write(f"**{e['status']}** at {e['location']} ({e['at']})")
    st.caption(f"Last refreshed {datetime.now():%H:%M:%S}")


st.title("Paper Shipment Tracker")
init_db()
dashboard, new, update = st.tabs(["Live map", "New shipment", "Update status"])

with new:
    paper_type = st.selectbox("Paper type", ["A4", "A3", "Newsprint", "Cardboard", "Kraft"])
    reams = st.number_input("Quantity (reams)", min_value=1, value=100)
    origin = st.selectbox("Origin", list(CITIES), index=None)
    destination = st.selectbox("Destination", list(CITIES), index=None)
    preview_map(origin, destination)
    eta = st.date_input("Expected delivery", date.today() + timedelta(days=3))
    if st.button("Create shipment"):
        if origin and destination and origin != destination:
            new_id = create_shipment(paper_type, reams, origin, destination, eta)
            st.success(f"Created PS-{new_id:04d}")
        else:
            st.error("Choose two different cities")

with update:
    active = {s["id"]: s for s in query("SELECT * FROM shipments WHERE status != 'Delivered'")}
    st.button("Reload shipment list")
    if not active:
        st.info("No active shipments")
    else:
        with st.form("update", clear_on_submit=True):
            sid = st.selectbox("Shipment", list(active), format_func=lambda i: label(active[i]))
            status = st.selectbox("New status", STATUSES[1:])
            location = st.selectbox("Current city", list(CITIES), index=None)
            if st.form_submit_button("Update"):
                if not location:
                    st.error("Choose the current city")
                elif update_status(sid, status, location):
                    st.success("Status updated")
                else:
                    st.error("That shipment is already delivered")

with dashboard:
    live_dashboard()
