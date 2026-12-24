import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { divIcon } from "leaflet";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  active,
  locationState,
  short,
  faults,
  type Ticket,
} from "@/lib/domain";
import { useData, Time } from "./data";
function Fit({ bounds }: { bounds: string }) {
  const map = useMap();
  useEffect(() => {
    const coords = JSON.parse(bounds);
    const fit = () => {
      map.invalidateSize({ pan: false });
      if (coords.length)
        map.fitBounds(coords, {
          padding: [42, 42],
          maxZoom: 15,
          animate: false,
        });
      else map.setView([24.86, 67.01], 12);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [bounds, map]);
  return null;
}
export default function Geo({ rows }: { rows: Ticket[] }) {
  const { members, points, selected, select, now } = useData();
  const [failed, fail] = useState(false),
    [layers, toggle] = useState([true, true, true]),
    [attempt, renew] = useState(0);
  type Pin = {
    coords: [number, number];
    type: number;
    t?: Ticket;
    label: string;
  };
  const groups = new Map<string, Pin[]>();
  function add(p: Pin) {
    if (
      !layers[p.type] ||
      !p.coords.every(Number.isFinite) ||
      Math.abs(p.coords[0]) > 90 ||
      Math.abs(p.coords[1]) > 180
    )
      return;
    const key = p.coords.join(",");
    groups.set(key, [...(groups.get(key) || []), p]);
  }
  rows.forEach((t) => {
    add({
      coords: [t.lat, t.lng],
      type: 0,
      t,
      label: short(t.id) + " · " + faults[t.fault],
    });
  });
  rows.forEach((t) => {
    if (
      t.tech &&
      active(t) &&
      t.lastGps &&
      t.gpsLat != null &&
      t.gpsLng != null &&
      Number.isFinite(Date.parse(t.lastGps))
    )
      add({
        coords: [t.gpsLat, t.gpsLng],
        type: 2,
        t,
        label:
          (members.find((m) => m.id === t.tech)?.name || "Technician") +
          " · " +
          locationState(t, now),
      });
  });
  points.forEach((p) =>
    add({ coords: [p.lat, p.lng], type: 1, label: p.name + " · " + p.id }),
  );
  const pins = Array.from(groups.values());
  return (
    <>
      <div className="mapCanvas">
        <MapContainer
          center={[24.86, 67.01]}
          zoom={12}
          scrollWheelZoom={false}
          style={{ height: "100%" }}
        >
          <TileLayer
            key={attempt}
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            eventHandlers={{ tileerror: () => fail(true) }}
          />
          <Fit bounds={JSON.stringify(pins.map((g) => g[0].coords))} />
          {pins.map((group) => {
            const p = group[0],
              chosen = group.some((a) => a.t?.id === selected);
            const title = group.map((a) => a.label).join(" / ");
            const style =
              p.type === 0
                ? p.t?.priority === 3
                  ? "hot"
                  : "normal"
                : p.type === 1
                  ? "water"
                  : "tech";
            const icon = divIcon({
              className: "pin " + style + (chosen ? " picked" : ""),
              html:
                "<span>" +
                ["!", "W", "T"][p.type] +
                "</span>" +
                (group.length > 1 ? "<sup>" + group.length + "</sup>" : ""),
              iconSize: [30, 30],
              iconAnchor: [15, 15],
              popupAnchor: [0, -15],
            });
            return (
              <Marker
                key={p.coords.join()}
                position={p.coords}
                icon={icon}
                title={title}
                alt={title}
              >
                <Popup>
                  <div className="stack">
                    <small>{p.coords.join(", ")}</small>
                    {group.map((a) =>
                      a.t ? (
                        <button
                          key={a.label}
                          className="link"
                          onClick={() => select(a.t!.id)}
                        >
                          {a.label}
                          {a.type === 2 && (
                            <>
                              <br />
                              <Time date={a.t.lastGps} exact />
                            </>
                          )}
                        </button>
                      ) : (
                        <Link
                          key={a.label}
                          href={
                            "/points?q=" +
                            encodeURIComponent(a.label.split(" · ").at(-1)!)
                          }
                        >
                          {a.label}
                        </Link>
                      ),
                    )}
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
        {failed && (
          <div className="mapError">
            Map tiles unavailable. Locations still listed.{" "}
            <button
              className="link"
              onClick={() => {
                fail(false);
                renew(attempt + 1);
              }}
            >
              Retry
            </button>
          </div>
        )}
      </div>
      <div className="legend row flex-wrap">
        {["Incidents", "Water points", "Technicians"].map((v, i) => (
          <label key={v} className="row">
            <input
              type="checkbox"
              checked={layers[i]}
              onChange={() => toggle(layers.map((x, j) => (i === j ? !x : x)))}
            />
            {["!", "W", "T"][i]} · {v}
          </label>
        ))}
      </div>
    </>
  );
}
