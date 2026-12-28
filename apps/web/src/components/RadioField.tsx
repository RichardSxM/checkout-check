import { FieldError } from 'react-aria-components/FieldError';
import { Label } from 'react-aria-components/Label';
import { RadioField as AriaRadioField, RadioButton, RadioGroup } from 'react-aria-components/RadioGroup';
import { Text } from 'react-aria-components/Text';
import { useTyped } from '../use-typed.ts';
import { useMistake } from './Form.tsx';
import { BOX, CHOICE, FIELD, type FieldProps, HELP, LABEL, labelText, MISTAKE, mistakeText } from './field.tsx';

export interface RadioFieldProps extends FieldProps {
  options: { value: string; label: string }[];
  defaultValue?: string;
}

export function RadioField({ options, defaultValue, ...field }: RadioFieldProps) {
  const [value, setValue] = useTyped<string | null>(
    defaultValue ?? null,
    () => document.querySelector<HTMLInputElement>(`input[name="${CSS.escape(field.name)}"]:checked`)?.value,
  );
  const mistake = useMistake(field.name);
  return (
    <RadioGroup
      name={field.name}
      value={value}
      onChange={setValue}
      isRequired={!field.isOptional}
      isInvalid={mistake !== undefined}
      className={FIELD}
    >
      <Label className={LABEL}>{labelText(field)}</Label>
      {field.help && (
        <Text slot="description" className={HELP}>
          {field.help}
        </Text>
      )}
      {options.map((option, i) => (
        // The first option has the name as its id, so the list of mistakes can link to the group.
        <AriaRadioField key={option.value} value={option.value} id={i === 0 ? field.name : undefined}>
          <RadioButton className={CHOICE}>
            {/* The dot is a thick border, because high contrast mode removes backgrounds. */}
            <span className={`${BOX} rounded-full group-data-selected:border-7 group-data-selected:border-action`} />
            {option.label}
          </RadioButton>
        </AriaRadioField>
      ))}
      {mistake && <FieldError className={MISTAKE}>{mistakeText(mistake)}</FieldError>}
    </RadioGroup>
  );
}
