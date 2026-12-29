import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, screen, waitFor, within } from 'storybook/test';

import { CartProvider } from '@/lib/cart-context';
import { TooltipProvider } from '@/components/ui/tooltip';
import { SiteHeader } from './siteHeader';

const meta = {
  title: 'Organism/Header',
  component: SiteHeader,
  // This component will have an automatically generated Autodocs entry: https://storybook.js.org/docs/writing-docs/autodocs
  tags: ['autodocs'],
  parameters: {
    // More on how to position stories at: https://storybook.js.org/docs/configure/story-layout
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <CartProvider>
        <TooltipProvider delayDuration={0}>
          <Story />
        </TooltipProvider>
      </CartProvider>
    ),
  ],
} satisfies Meta<typeof SiteHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Open cart' })).not.toBeInTheDocument();
  },
};

export const StripeShop: Story = {
  args: { showCart: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Open cart' })).toBeVisible();
  },
};

export const MobileMenu: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: {
    nextjs: { navigation: { pathname: '/about' } },
    a11y: { test: 'error' },
  },
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole('button', { name: 'Open menu' });
    await userEvent.click(trigger);
    const dialog = within(await screen.findByRole('dialog', { name: 'Explore Moonafique' }));
    await expect(dialog.getByRole('heading', { name: 'Explore Moonafique' })).toHaveFocus();
    await expect(dialog.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
    await expect(dialog.getByRole('link', { name: 'Commissions' })).toHaveAttribute('href', '/customs');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());

    await userEvent.keyboard('{Enter}');
    const menu = within(await screen.findByRole('dialog', { name: 'Explore Moonafique' }));
    const search = menu.getByRole('searchbox', { name: 'Search featured pieces' });
    await expect(search).toBeVisible();
    await expect(search).toHaveAttribute('placeholder', 'Featured pieces');
    await expect(menu.getByRole('button', { name: 'Close' })).toBeVisible();
  },
};

export const MobileSearch: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: {
    nextjs: { navigation: { pathname: '/about' } },
    a11y: { test: 'error' },
  },
  play: async ({ canvas, userEvent }) => {
    const label = 'Search featured pieces';
    const trigger = canvas.getByRole('button', { name: label });
    const initialUrl = window.location.href;
    await expect(canvas.queryByRole('searchbox')).not.toBeInTheDocument();
    await userEvent.click(trigger);
    const dialog = within(await screen.findByRole('dialog', { name: label }));
    await expect(dialog.getByRole('heading', { name: label })).toHaveFocus();
    await expect(window.location.href).toBe(initialUrl);
    await userEvent.keyboard('{Tab}');
    const input = dialog.getByRole('searchbox', { name: label });
    await expect(input).toHaveFocus();
    await userEvent.type(input, 'lyre');
    const form = dialog.getByRole<HTMLFormElement>('search');
    await expect(form).toHaveAttribute('action', '/#shop');
    await expect(form).toHaveAttribute('method', 'GET');
    await expect(new FormData(form).get('search')).toBe('lyre');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(window.location.href).toBe(initialUrl);
    await userEvent.keyboard('{Enter}');
    await expect(await screen.findByRole('heading', { name: label })).toHaveFocus();
  },
};
