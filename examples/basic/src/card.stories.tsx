import type { Meta, StoryObj } from '@storybook/react-vite';
import { Card } from './card';

const meta = {
  component: Card,
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: 'Static card',
    children: 'The content of this card never changes.',
  },
};

export const MaskedTimestamp: Story = {
  args: { title: 'Report', children: null },
  render: (args) => (
    <Card title={args.title}>
      Generated at
      {/* The mask takes the size of the element, and an inline element would take the width of
          the text, which changes with the time ("11" is kerned). */}
      <time data-vrt-dynamic style={{ display: 'block' }}>
        {new Date().toISOString()}
      </time>
    </Card>
  ),
  parameters: { vrt: { mask: '[data-vrt-dynamic]' } },
};

export const CardOnly: Story = {
  args: Default.args,
  parameters: { vrt: { capture: 'section' } },
};
