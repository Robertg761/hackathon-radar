"use client";

import { Component, createRef, type ReactNode } from "react";

// The card grid. When the order of its cards changes (a preference, a taste
// update, a new sort, a filter, a live arrival), each card glides from where
// it was to where it now belongs instead of jumping there.
//
// This is the FLIP technique: just before React reorders the DOM, note where
// every card is on screen (First); after the reorder, note where layout has
// put it (Last); give it a transform that places it back where it was
// (Invert) and animate that transform away (Play). Only `transform` is ever
// animated, so layout never shifts, and when a flight ends the card has no
// transform left at all.
//
// A class component because `getSnapshotBeforeUpdate` is the one place React
// lets us measure the DOM before it changes. Measuring there (rather than
// remembering positions from an earlier render) means a resize, an opened
// breakdown or anything else that moved cards in between cannot leave a
// stale starting point, and a card that is already in flight starts its next
// flight from exactly where it is on screen: quick changes in a row (a
// slider) stay smooth instead of piling up.
//
// The page re-renders every second for the countdowns. Those renders leave
// `order` unchanged, so nothing is measured and no flight is touched.

const DURATION_MS = 520;
const EASING = "cubic-bezier(0.2, 0.7, 0.2, 1)";
/** Moves smaller than this are rounding, not travel. */
const MIN_PX = 1;

type Spot = { x: number; y: number };
type Spots = Map<string, Spot>;

type Props = {
  /** The ids of the items in order, joined. A flight starts when it changes. */
  order: string;
  className?: string;
  /** Items: direct children carrying `data-flip="<id>"`. */
  children: ReactNode;
};

export class FlipGrid extends Component<Props, object, Spots | null> {
  private root = createRef<HTMLDivElement>();
  private flights = new Map<HTMLElement, Animation>();

  private items() {
    const out: [string, HTMLElement][] = [];
    for (const el of this.root.current?.children ?? []) {
      if (el instanceof HTMLElement && el.dataset.flip)
        out.push([el.dataset.flip, el]);
    }
    return out;
  }

  /**
   * Where each item is on screen right now, flights included. In viewport
   * coordinates on purpose: if the same update also moves the whole grid (a
   * strip appears above it) or the browser adjusts the scroll position, the
   * card still starts its flight from the exact spot the visitor saw it in.
   */
  private measure(): Spots {
    const spots: Spots = new Map();
    for (const [id, el] of this.items()) {
      const r = el.getBoundingClientRect();
      spots.set(id, { x: r.left, y: r.top });
    }
    return spots;
  }

  private land() {
    this.flights.forEach((flight) => flight.cancel());
    this.flights.clear();
  }

  getSnapshotBeforeUpdate(prev: Props): Spots | null {
    if (prev.order === this.props.order) return null;
    // With motion off the order just changes.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.land();
      return null;
    }
    return this.measure();
  }

  componentDidUpdate(_prev: Props, _state: object, first: Spots | null) {
    if (!first) return;
    // Flights in progress end here; `first` already has where they got to.
    this.land();
    const last = this.measure();
    for (const [id, el] of this.items()) {
      const from = first.get(id);
      const to = last.get(id);
      // An item that has just entered has nowhere to come from.
      if (!from || !to) continue;
      const dx = from.x - to.x;
      const dy = from.y - to.y;
      if (Math.abs(dx) < MIN_PX && Math.abs(dy) < MIN_PX) continue;
      const flight = el.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
        { duration: DURATION_MS, easing: EASING },
      );
      this.flights.set(el, flight);
      const done = () => {
        if (this.flights.get(el) === flight) this.flights.delete(el);
      };
      flight.addEventListener("finish", done);
      flight.addEventListener("cancel", done);
    }
  }

  componentWillUnmount() {
    this.land();
  }

  render() {
    return (
      <div
        ref={this.root}
        className={`flip-grid ${this.props.className ?? ""}`}
      >
        {this.props.children}
      </div>
    );
  }
}
