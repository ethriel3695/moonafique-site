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

export const Default: Story = {};

export const CollectionsLinkFocused: Story = {
  play: async ({ canvas, userEvent }) => {
    const collectionsLink = canvas.getByRole('link', { name: 'See what we make' });
    await userEvent.tab();
    await expect(collectionsLink).toHaveFocus();
    await expect(collectionsLink).toHaveAttribute('href', '/#collections');
  },
};
