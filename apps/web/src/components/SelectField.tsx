import { useMistake } from './Form.tsx';
import { CONTROL, FIELD, type FieldProps, HELP, LABEL, labelText, MISTAKE, mistakeText } from './field.tsx';

export interface SelectFieldProps extends FieldProps {
  options: { value: string; label: string }[];
  defaultValue?: string;
}

/** The browser's own list, because it already works everywhere, also on a phone. */
export function SelectField({ options, defaultValue = '', ...field }: SelectFieldProps) {
  const mistake = useMistake(field.name);
  const help = `${field.name}-uitleg`;
  const problem = `${field.name}-fout`;
  return (
    <div className={FIELD}>
      <label htmlFor={field.name} className={LABEL}>
        {labelText(field)}
      </label>
      {field.help && (
        <span id={help} className={HELP}>
          {field.help}
        </span>
      )}
      <select
        id={field.name}
        name={field.name}
        defaultValue={defaultValue}
        aria-required={!field.isOptional}
        aria-invalid={mistake ? true : undefined}
        aria-describedby={[field.help && help, mistake && problem].filter(Boolean).join(' ') || undefined}
        className={CONTROL}
      >
        <option value="">Maak een keuze</option>
        {options.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {mistake && (
        <span id={problem} className={MISTAKE}>
          {mistakeText(mistake)}
        </span>
      )}
    </div>
  );
}
