import { CheckboxField as AriaCheckboxField, CheckboxButton } from 'react-aria-components/Checkbox';
import { FieldError } from 'react-aria-components/FieldError';
import { Text } from 'react-aria-components/Text';
import { useMistake } from './Form.tsx';
import { BOX, CHOICE, FIELD, type FieldProps, HELP, labelText, MISTAKE, mistakeText } from './field.tsx';
import { Icon } from './Icon.tsx';

export interface CheckboxFieldProps extends FieldProps {
  defaultSelected?: boolean;
}

export function CheckboxField({ defaultSelected, ...field }: CheckboxFieldProps) {
  const mistake = useMistake(field.name);
  return (
    <AriaCheckboxField
      id={field.name}
      name={field.name}
      defaultSelected={defaultSelected}
      isRequired={!field.isOptional}
      isInvalid={mistake !== undefined}
      className={FIELD}
    >
      <CheckboxButton className={CHOICE}>
        {({ isSelected }) => (
          <>
            <span
              className={`${BOX} rounded-md group-data-selected:border-action group-data-selected:bg-action group-data-selected:group-data-hovered:bg-action-strong`}
            >
              {isSelected && <Icon shape="success" />}
            </span>
            {labelText(field)}
          </>
        )}
      </CheckboxButton>
      {field.help && (
        <Text slot="description" className={HELP}>
          {field.help}
        </Text>
      )}
      {mistake && <FieldError className={MISTAKE}>{mistakeText(mistake)}</FieldError>}
    </AriaCheckboxField>
  );
}
