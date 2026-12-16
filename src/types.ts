export type ModuleRecord = {
  id: string
  name: string
  pages: string[]
}

export type Organization = {
  id: string
  code: string
  name: string
  addressLine1: string
  addressLine2: string
  location: string
  country: string
  state: string
  district: string
  pinCode: string
  mobileNo: string
  email: string
  contactPerson: string
  contactNo: string
  gst: string
  pan: string
  msme: string
  modules: string[]
  logo: string
  isActive: boolean
}

export type College = Organization & {
  organizationId: string
  licenseValidFrom: string
  licenseValidTo: string
}

export type PeriodTiming = {
  id: string
  name: string
  fromTime: string
  toTime: string
}

export type TimetableEntry = {
  id: string
  academicYear: string
  className: string
  section: string
  day: string
  periodId: string
  subject: string
  teacher: string
}

export type AppUser = {
  name: string
  role: 'Super Admin' | 'College Admin' | 'Teacher' | 'Student'
  college?: string
  className?: string
  section?: string
  allowedPages?: string[]
  roleId?: string
}
