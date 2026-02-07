import { render } from '@react-email/components';
import React from 'react';
import type { ComponentType } from 'react';

export async function renderEmailTemplate<T extends Record<string, any>>(
  Template: ComponentType<T>,
  props: T
): Promise<string> {
  return render(React.createElement(Template, props));
}
