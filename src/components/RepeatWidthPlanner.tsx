import { useId, useState } from 'react';
import { planRepeatWidth } from '../lib/repeat-width';

type Unit = 'cm' | 'in';
type WidthInput = {
  text: string;
  unit: Unit;
  cm: number | null;
  choice: 'below' | 'above';
};
const initialInput: WidthInput = { text: '', unit: 'cm', cm: null, choice: 'below' };
const cmPerUnit = { cm: 1, in: 2.54 };

function displayWidth(cm: number, unit: Unit) {
  const value = cm / cmPerUnit[unit];
  return (value > 0 && value < .01 ? '<0.01' : Number(value.toFixed(2))) + ' ' + unit;
}

export default function RepeatWidthPlanner({
  projectId,
  stitches,
  gauge,
  current,
  maximum,
  onApply,
}: {
  projectId: string;
  stitches: number;
  gauge: number;
  current: number;
  maximum: number;
  onApply: (count: number) => void;
}) {
  const id = useId();
  const storageKey = 'purlmere:repeat-width:' + projectId;
  const [input, setInput] = useState<WidthInput>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (
        saved &&
        (saved.unit === 'cm' || saved.unit === 'in') &&
        typeof saved.text === 'string' &&
        (saved.cm === null || Number.isFinite(saved.cm))
      ) {
        return { ...saved, choice: saved.choice === 'above' ? 'above' : 'below' };
      }
    } catch {
      // A blocked or cleared session store still permits a new calculation.
    }
    return initialInput;
  });
  const options = planRepeatWidth(stitches, gauge, input.cm ?? 0);
  const selected = options[input.choice === 'above' ? options.length - 1 : 0];
  const invalid = input.text !== '' && !selected;
  const previewLimit = selected && selected.repeats > maximum;
  function update(next: WidthInput) {
    setInput(next);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Keep working in this drawer when session storage is unavailable.
    }
  }
  return (
    <div className="repeat-planner">
      <label htmlFor={id + 'width'}>Target width</label>
      <div className="repeat-planner-input">
        <input
          id={id + 'width'}
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          placeholder={input.unit === 'cm' ? 'e.g. 50' : 'e.g. 20'}
          value={input.text}
          aria-describedby={id + 'basis' + (invalid ? ' ' + id + 'error' : '')}
          aria-invalid={invalid || undefined}
          onChange={(event) => {
            const text = event.target.value;
            const value = event.target.valueAsNumber;
            const cm = Number.isFinite(value) ? value * cmPerUnit[input.unit] : null;
            update({ ...input, text, cm });
          }}
        />
        <select
          aria-label="Width unit"
          value={input.unit}
          onChange={(event) => {
            const unit = event.target.value as Unit;
            const value = input.cm === null ? null : input.cm / cmPerUnit[unit];
            const text = value === null ? '' : String(Number(value.toFixed(4)) || value);
            update({ ...input, unit, text });
          }}
        >
          <option value="cm">cm</option>
          <option value="in">in</option>
        </select>
      </div>
      <p id={id + 'basis'} className="field-note">
        One flat repeat spans {displayWidth(10 * stitches / gauge, input.unit)} at your gauge, across all {stitches} chart {stitches === 1 ? 'column' : 'columns'}.
      </p>
      <span role="status" className="visually-hidden">
        {selected && `Selected ${selected.repeats === 1 ? 'one repeat' : selected.repeats + ' repeats'}, ${displayWidth(selected.widthCm, input.unit)}.`}
      </span>
      {invalid && (
        <p id={id + 'error'} className="field-note" role="alert">
          {input.cm !== null && input.cm > 0 ? 'Enter a smaller width.' : 'Enter a width greater than zero.'}
        </p>
      )}
      {selected && (
        <>
          <fieldset className="repeat-options">
            <legend>Whole repeats</legend>
            {options.map((option, index) => {
              const difference = option.differenceCm;
              const fit = difference === 0 ? 'Exact fit' :
                displayWidth(Math.abs(difference), input.unit) + (difference < 0 ? ' short' : ' over');
              return (
                <label key={option.repeats} className="repeat-option">
                  {options.length > 1 && (
                    <input
                      type="radio"
                      name={id + 'fit'}
                      checked={option === selected}
                      onChange={() => update({ ...input, choice: index === 0 ? 'below' : 'above' })}
                    />
                  )}
                  <span>
                    <strong>{option.repeats.toLocaleString()} {option.repeats === 1 ? 'repeat' : 'repeats'} · {option.stitches.toLocaleString()} {option.stitches === 1 ? 'stitch' : 'stitches'}</strong>
                    <small>{displayWidth(option.widthCm, input.unit)} · {fit}</small>
                  </span>
                </label>
              );
            })}
          </fieldset>
          {previewLimit ? (
            <p className="field-note">This swatch can preview up to {maximum} {maximum === 1 ? 'repeat' : 'repeats'} across.</p>
          ) : (
            <button
              type="button"
              className="apply-repeat"
              aria-disabled={selected.repeats === current}
              onClick={() => {
                if (selected.repeats !== current) onApply(selected.repeats);
              }}
            >
              {selected.repeats === current ? 'Applied to swatch' : 'Apply to swatch'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
