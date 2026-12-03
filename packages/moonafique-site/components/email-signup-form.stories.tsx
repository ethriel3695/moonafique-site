import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn } from 'storybook/test';

import { EmailSignupForm, InvalidNewsletterEmailError } from './email-signup-form';

const meta = {
  title: 'Molecule/Email Signup Form',
  component: EmailSignupForm,
  tags: ['autodocs'],
  args: { subscribe: fn<(email: string, website: string) => Promise<void>>(async () => {}) },
  decorators: [
    (Story) => (
      <div className="w-full max-w-xl rounded-2xl bg-primary p-4 text-primary-foreground">
        <Story />
      </div>
    ),
  ],
  parameters: {
    layout: 'centered',
    a11y: { test: 'error' },
  },
} satisfies Meta<typeof EmailSignupForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const email = 'collector@example.invalid';
const serviceError = 'We couldn’t reach the signup service. Check your connection and try again.';

export const InvalidEmail: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const request = Promise.withResolvers<void>();
    args.subscribe!.mockReturnValueOnce(request.promise);
    const input = canvas.getByRole('textbox', { name: 'Email address' });
    await userEvent.type(input, 'collector@localhost');
    await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
    await expect(input).toHaveAttribute('readonly');
    await expect(canvas.getByRole('button', { name: 'Subscribing...' })).toBeDisabled();
    request.reject(new InvalidNewsletterEmailError());

    const message = 'Please check your email address and try again.';
    await expect(await canvas.findByRole('alert')).toHaveTextContent(message);
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).not.toHaveAttribute('readonly');
    await expect(input).toHaveAccessibleDescription(message);
  },
};

export const RetryableError: Story = {
  play: async ({ args, canvas, userEvent }) => {
    args.subscribe!.mockRejectedValueOnce(new Error(serviceError));
    const input = canvas.getByRole('textbox', { name: 'Email address' });
    const submit = canvas.getByRole('button', { name: 'Subscribe' });
    await userEvent.type(input, email);
    await userEvent.click(submit);

    await expect(await canvas.findByRole('alert')).toHaveTextContent(serviceError);
    await expect(input).toHaveValue(email);
    await expect(input).not.toHaveAttribute('aria-invalid', 'true');
    await expect(submit).toBeEnabled();
    await expect(args.subscribe).toHaveBeenCalledTimes(1);
    await expect(args.subscribe).toHaveBeenCalledWith(email, '');
  },
};

export const CheckYourInbox: Story = {
  play: async (context) => {
    await RetryableError.play!(context);
    const { args, canvas, userEvent } = context;
    await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
    await expect(await canvas.findByRole('status')).toHaveTextContent('One more step: check your inbox.');
    await expect(canvas.queryByRole('alert')).not.toBeInTheDocument();
    await expect(args.subscribe).toHaveBeenCalledTimes(2);
    await expect(args.subscribe).toHaveBeenNthCalledWith(2, email, '');
  },
};
