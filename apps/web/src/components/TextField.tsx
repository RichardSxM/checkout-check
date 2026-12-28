import { FieldError } from 'react-aria-components/FieldError';
import { Input } from 'react-aria-components/Input';
import { Label } from 'react-aria-components/Label';
import { Text } from 'react-aria-components/Text';
import { TextArea } from 'react-aria-components/TextArea';
import { TextField as AriaTextField } from 'react-aria-components/TextField';
import { useTyped } from '../use-typed.ts';
import { useMistake } from './Form.tsx';
import { CONTROL, FIELD, type FieldProps, HELP, LABEL, labelText, MISTAKE, mistakeText } from './field.tsx';

export interface TextFieldProps extends FieldProps {
  type?: 'text' | 'email' | 'password' | 'url' | 'tel';
  /** More than one makes it a field for several lines. */
  rows?: number;
  defaultValue?: string;
  /** What the browser may fill in, such as "email" or "current-password". */
  autoComplete?: string;
}

/** There is no placeholder on purpose: it goes away while typing. Use `help`. */
export function TextField({ type = 'text', rows = 1, defaultValue = '', autoComplete, ...field }: TextFieldProps) {
  const [value, setValue] = useTyped(defaultValue, () => {
    const control = document.getElementById(field.name);
    return control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement ? control.value : undefined;
  });
  const mistake = useMistake(field.name);
  return (
    <AriaTextField
      id={field.name}
      name={field.name}
      type={type}
      value={value}
      onChange={setValue}
      autoComplete={autoComplete}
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
      {rows > 1 ? <TextArea rows={rows} className={CONTROL} /> : <Input className={CONTROL} />}
      {mistake && <FieldError className={MISTAKE}>{mistakeText(mistake)}</FieldError>}
    </AriaTextField>
  );
}
