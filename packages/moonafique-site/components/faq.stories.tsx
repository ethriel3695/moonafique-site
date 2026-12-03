import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect } from 'storybook/test';

import { FAQ } from './faq';

const meta = {
  title: 'Organism/FAQ',
  component: FAQ,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
  },
} satisfies Meta<typeof FAQ>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const OpensAnswer: Story = {
  play: async ({ canvas, userEvent }) => {
    const shippingQuestion = canvas.getByRole('button', {
      name: /how long does shipping take\?/i,
    });

    const shippingAnswer = canvas.getByText(/^standard shipping\b/i);
    await expect(shippingQuestion).toHaveAttribute('aria-expanded', 'false');
    await expect(shippingAnswer).not.toBeVisible();
    await userEvent.tab();
    await userEvent.tab();
    await expect(shippingQuestion).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(shippingQuestion).toHaveAttribute('aria-expanded', 'true');
    await expect(shippingAnswer).toBeVisible();
  },
};

export const Materials: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'What materials do you use for your 3D prints?' }));
    await expect(canvas.getByText(/we print most of our pieces with PLA or PETG/i)).toBeVisible();
  },
};
