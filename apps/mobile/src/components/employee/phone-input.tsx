import { useState } from 'react';
import { View } from 'react-native';

import { DIAL_CODES, splitPhone } from '@/components/employee/phone';
import { Field, Row, SelectField } from '@/components/ui';
import { spacing } from '@/theme';

const OPTIONS = DIAL_CODES.map((item) => ({ value: item.code, label: `+${item.code}`, hint: item.country }));

/** Country code picker + national number. Emits "+<dial><number>" ("" when empty); the API normalises to E.164. */
export function PhoneInput({
  label = 'Phone',
  value,
  onChange,
  disabled,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  // Local state so changing the country before typing a number isn't lost. "" = a code that isn't in the list.
  const [dial, setDial] = useState(() => splitPhone(value).dial);
  const prefix = `+${dial}`;
  const national = value.startsWith(prefix) ? value.slice(prefix.length) : splitPhone(value).national;

  function emit(code: string, number: string) {
    const digits = number.replace(/\D/g, '').replace(/^0+/, '');
    onChange(digits ? `+${code}${digits}` : '');
  }

  return (
    <Row gap={spacing.sm}>
      <View style={{ width: 108 }}>
        <SelectField
          label="Code"
          value={dial}
          options={OPTIONS}
          placeholder="+"
          disabled={disabled}
          onChange={(code) => {
            setDial(code);
            emit(code, national);
          }}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Field
          label={label}
          value={national}
          onChangeText={(text) => emit(dial, text)}
          keyboardType="phone-pad"
          autoComplete="off"
          placeholder="98765 43210"
          disabled={disabled}
        />
      </View>
    </Row>
  );
}
