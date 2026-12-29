import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect } from 'storybook/test';

import { Hero } from './hero';

const meta = {
  title: 'Organism/Hero',
  component: Hero,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
  },
} satisfies Meta<typeof Hero>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', {
      level: 1, name: 'Our whole family makes art together.',
    })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'See what we make' })).toHaveAttribute('href', '/#collections');
  },
};
