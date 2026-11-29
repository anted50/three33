import { assert } from '~/lib/assert'
import { apiCall } from './api'
import type { HoldMinutes } from './hold-time'
import type { ReminderMinutes } from './reminder'
import type { SlotStep } from './slot-step'

/**
 * Admin pages' client for /api/v1/admin/* (booking: services, schedule,
 * appointments, fee). Same-origin, so the admin's `uc_session` cookie — the
 * one /admin signs in with — goes along and `adminOnly` lets it through.
 * Each route file documents its endpoint; shapes here mirror those docs.
 */

export interface AdminService {
  id: string
  name: string
  description: string | null
  durationMinutes: number
  /** Mungu, paid at the shop. Null = not shown. */
  price: number | null
  isActive: boolean
  sortOrder: number
}

export type ServiceInput = {
  name: string
  description?: string | null
  durationMinutes: number
  price?: number | null
  isActive?: boolean
  sortOrder?: number
}

export type AppointmentStatus = 'pending' | 'booked' | 'cancelled'

export interface Appointment {
  id: string
  bookingNo: string
  source: 'online' | 'admin'
  status: AppointmentStatus
  serviceId: string | null
  serviceName: string
  durationMinutes: number
  startsAt: string
  endsAt: string
  customerName: string
  customerPhone: string
  customerEmail: string | null
  note: string | null
  bookingFee: number
  paidAt: string | null
  expiresAt: string | null
  confirmationSentAt: string | null
  cancelledAt: string | null
  createdAt: string
}

export interface ScheduleDay {
  date: string
  windows: { id: string; startsAt: string; endsAt: string }[]
  appointments: { id: string; bookingNo: string; status: AppointmentStatus; startsAt: string; endsAt: string; serviceName: string; customerName: string }[]
}

export type ScheduleEntry =
  | { from: string; to: string; weekdays?: number[]; start: string; end: string }
  | { from: string; to: string; weekdays?: number[]; closed: true }

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) })

export const adminBookingApi = {
  services: () => apiCall<AdminService[]>('/admin/services'),
  createService: (input: ServiceInput) => apiCall<AdminService>('/admin/services', json('POST', input)),
  updateService: (id: string, patch: Partial<ServiceInput>) => apiCall<AdminService>(`/admin/services/${id}`, json('PATCH', patch)),

  bookingFee: () => apiCall<{ bookingFee: number | null }>('/admin/booking-fee'),
  setBookingFee: (bookingFee: number) => apiCall<{ bookingFee: number }>('/admin/booking-fee', json('PUT', { bookingFee })),
  slotStep: () => apiCall<{ slotStep: SlotStep }>('/admin/slot-step'),
  setSlotStep: (slotStep: SlotStep) => apiCall<{ slotStep: SlotStep }>('/admin/slot-step', json('PUT', { slotStep })),
  holdMinutes: () => apiCall<{ holdMinutes: HoldMinutes }>('/admin/hold-minutes'),
  setHoldMinutes: (holdMinutes: HoldMinutes) =>
    apiCall<{ holdMinutes: HoldMinutes }>('/admin/hold-minutes', json('PUT', { holdMinutes })),
  reminderMinutes: () => apiCall<{ reminderMinutes: ReminderMinutes }>('/admin/reminder-minutes'),
  setReminderMinutes: (reminderMinutes: ReminderMinutes) =>
    apiCall<{ reminderMinutes: ReminderMinutes }>('/admin/reminder-minutes', json('PUT', { reminderMinutes })),

  /** This device's notifications (lib/admin-push.ts). publicKey null = not set up on the server. */
  push: (endpoint?: string) =>
    apiCall<{ publicKey: string | null; subscribed: boolean }>(`/admin/push${endpoint ? `?${new URLSearchParams({ endpoint })}` : ''}`),
  savePush: (subscription: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    apiCall<{ subscribed: boolean }>('/admin/push', json('POST', subscription)),
  removePush: (endpoint: string) => apiCall<{ subscribed: boolean }>('/admin/push', json('DELETE', { endpoint })),
  testPush: (endpoint: string) => apiCall<{ sent: number; failed: number }>('/admin/push', json('PUT', { endpoint })),

  appointments: (from: string, to: string, status?: AppointmentStatus) =>
    apiCall<Appointment[]>(`/admin/appointments?${new URLSearchParams({ from, to, ...(status ? { status } : {}) })}`),
  createAppointment: (input: {
    serviceId: string
    startsAt: string
    customerName: string
    customerPhone: string
    customerEmail?: string | null
    note?: string | null
  }) => apiCall<Appointment>('/admin/appointments', json('POST', input)),
  reschedule: (id: string, startsAt: string) => apiCall<Appointment>(`/admin/appointments/${id}/reschedule`, json('POST', { startsAt })),
  cancel: (id: string) => apiCall<Appointment>(`/admin/appointments/${id}/cancel`, json('POST', {})),
  resendConfirmation: (id: string) =>
    apiCall<{ outcome: 'sent' | 'mail_disabled' | 'no_email' }>(`/admin/appointments/${id}/resend-confirmation`, json('POST', {})),

  schedule: (from: string, to: string) => apiCall<ScheduleDay[]>(`/admin/schedule?${new URLSearchParams({ from, to })}`),
  applySchedule: (entries: ScheduleEntry[]) => apiCall<ScheduleDay[]>('/admin/schedule', json('PUT', { entries })),
  deleteWindow: (id: string) => apiCall<null>(`/admin/schedule/${id}`, { method: 'DELETE' }),
}

/** An Ulaanbaatar wall-clock time as the API's ISO instant: 2026-10-29 + 14:30. */
export function ubInstant(date: string, time: string): string {
  // Date and time inputs give exactly these shapes; anything else would make
  // an instant the API reads differently, or not at all.
  assert(/^\d{4}-\d{2}-\d{2}$/.test(date), `ubInstant: not a YYYY-MM-DD date: ${date}`)
  assert(/^\d{2}:\d{2}$/.test(time), `ubInstant: not an HH:MM time: ${time}`)
  return `${date}T${time}:00+08:00`
}
