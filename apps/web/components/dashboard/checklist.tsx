import { Checkbox } from "@/components/ui/checkbox";

interface ChecklistProps {
  legend: string;
  items: { id: string; name: string }[];
  chosen: string[];
  onChange: (ids: string[]) => void;
}

export function Checklist({ legend, items, chosen, onChange }: ChecklistProps) {
  if (items.length === 0) return null;
  return (
    // A fieldset grows with a long name unless it is told that it may shrink.
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="flex max-h-44 scroll-fade flex-col overflow-y-auto rounded-control border px-3 py-1.5">
        {items.map(({ id, name }) => (
          <div className="flex min-h-8 min-w-0 items-center pointer-coarse:min-h-11 [&_label]:w-full [&_label]:min-w-0 [&_label>span:last-child]:truncate" key={id}>
            <Checkbox
              checked={chosen.includes(id)}
              label={name}
              onChange={(checked) => onChange(checked ? [...chosen, id] : chosen.filter((each) => each !== id))}
            />
          </div>
        ))}
      </div>
    </fieldset>
  );
}
