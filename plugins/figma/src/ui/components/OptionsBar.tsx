/**
 * The style controls, the same set as the docs site's toolbar: size and colour for every icon, then rarity, gradient, foil and duo for set symbols, and cost and shadow for mana symbols. Each family's controls show only when its icons are in the grid.
 */

import { rarities } from "@mtgkit/keyrune";
import { type JSX, useEffect, useState } from "react";
import type { Options } from "../icons/render.js";
import type { FamilyFilter } from "../settings.js";
import { Input } from "./Input.js";
import "./OptionsBar.css";

interface OptionsBarProps {
  family: FamilyFilter;
  options: Options;
  onChange: (options: Options) => void;
}

const capitalise = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

const Toggle = ({
  label,
  checked,
  disabled = false,
  onChange
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}): JSX.Element => (
  <label className="options__toggle">
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.checked)}
    />
    {label}
  </label>
);

/** A number field that can be cleared while typing: it reports only valid sizes and shows the current one again on blur. */
const SizeInput = ({
  value,
  onChange
}: {
  value: number;
  onChange: (size: number) => void;
}): JSX.Element => {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  return (
    <Input
      className="options__size"
      type="number"
      min={1}
      max={4096}
      value={draft}
      onChange={(event) => {
        setDraft(event.currentTarget.value);
        const size = event.currentTarget.valueAsNumber;
        if (size >= 1 && size <= 4096) onChange(size);
      }}
      onBlur={() => setDraft(String(value))}
    />
  );
};

export const OptionsBar = ({
  family,
  options,
  onChange
}: OptionsBarProps): JSX.Element => {
  const { keyrune, mana } = options;
  const setKeyrune = (patch: Partial<Options["keyrune"]>): void =>
    onChange({ ...options, keyrune: { ...keyrune, ...patch } });
  const setMana = (patch: Partial<Options["mana"]>): void =>
    onChange({ ...options, mana: { ...mana, ...patch } });

  return (
    <div className="options">
      <div className="options__row">
        <label className="options__field">
          Size
          <SizeInput
            value={options.size}
            onChange={(size) => onChange({ ...options, size })}
          />
          px
        </label>
        <label className="options__field">
          Colour
          <input
            className="options__color"
            type="color"
            value={options.color}
            onChange={(event) =>
              onChange({ ...options, color: event.currentTarget.value })
            }
          />
        </label>
      </div>
      {family === "mana" ? null : (
        <div className="options__row" role="group" aria-label="Set symbols">
          <span className="options__group">Sets</span>
          <label className="options__field">
            <span className="visually-hidden">Rarity</span>
            <select
              className="options__select"
              value={keyrune.rarity}
              onChange={(event) => {
                const rarity = [...rarities].find(
                  (value) => value === event.currentTarget.value
                );
                setKeyrune({ rarity: rarity ?? "none" });
              }}
            >
              <option value="none">No rarity</option>
              {rarities.map((rarity) => (
                <option key={rarity} value={rarity}>
                  {capitalise(rarity)}
                </option>
              ))}
            </select>
          </label>
          <Toggle
            label="Gradient"
            checked={keyrune.gradient || keyrune.foil}
            disabled={keyrune.foil}
            onChange={(gradient) => setKeyrune({ gradient })}
          />
          <Toggle
            label="Foil"
            checked={keyrune.foil}
            onChange={(foil) => setKeyrune({ foil })}
          />
          <Toggle
            label="Duo"
            checked={keyrune.duo}
            onChange={(duo) => setKeyrune({ duo })}
          />
        </div>
      )}
      {family === "keyrune" ? null : (
        <div className="options__row" role="group" aria-label="Mana symbols">
          <span className="options__group">Mana</span>
          <Toggle
            label="Cost circle"
            checked={mana.cost || mana.shadow}
            disabled={mana.shadow}
            onChange={(cost) => setMana({ cost })}
          />
          <Toggle
            label="Shadow"
            checked={mana.shadow}
            onChange={(shadow) => setMana({ shadow })}
          />
        </div>
      )}
    </div>
  );
};
