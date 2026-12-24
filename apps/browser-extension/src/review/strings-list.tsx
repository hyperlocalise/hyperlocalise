import type { Binding, BindingChoices } from "../page/match-strings";

const FEW = 200;

/** The strings found on the page. Unticking one leaves it without this context. */
export function StringsList({
  bindings,
  choices,
  onlyInScreenshot,
  textOf,
  selected,
  onSelect,
  onChoose,
}: {
  bindings: readonly Binding[];
  choices: BindingChoices;
  onlyInScreenshot: (id: number) => boolean;
  textOf: (id: number) => string;
  selected: number | null;
  onSelect: (id: number) => void;
  onChoose: (
    id: number,
    choice: { key: string; filePath: string | null } | null | undefined,
  ) => void;
}) {
  const left = Object.entries(choices)
    .filter(([, choice]) => choice === null)
    .map(([id]) => Number(id));
  return (
    <ul class="strings">
      {bindings.slice(0, FEW).map((binding) => (
        <li key={binding.captureId} aria-current={selected === binding.captureId}>
          <label class="check">
            <input
              type="checkbox"
              checked
              onChange={() => onChoose(binding.captureId, null)}
              onFocus={() => onSelect(binding.captureId)}
            />
            {binding.text.trim()}
          </label>
          {binding.candidates.length > 1 ? (
            <select
              aria-label={`String for ${binding.text.trim()}`}
              value={JSON.stringify([binding.key, binding.filePath])}
              onChange={(event) => {
                const [key, filePath] = JSON.parse(event.currentTarget.value) as [
                  string,
                  string | null,
                ];
                onChoose(binding.captureId, { key, filePath });
              }}
            >
              {binding.candidates.map(({ id, key, filePath }) => (
                <option key={id} value={JSON.stringify([key, filePath])}>
                  {key}
                  {filePath ? ` (${filePath})` : ""}
                </option>
              ))}
            </select>
          ) : (
            <span class="key">{binding.key}</span>
          )}
          {onlyInScreenshot(binding.captureId) && (
            <span class="supporting">Only in the screenshot</span>
          )}
        </li>
      ))}
      {bindings.length > FEW && <li>And {(bindings.length - FEW).toLocaleString()} more</li>}
      {left.map((id) => (
        <li key={id}>
          <label class="check">
            <input type="checkbox" checked={false} onChange={() => onChoose(id, undefined)} />
            <span class="supporting">{textOf(id)}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
