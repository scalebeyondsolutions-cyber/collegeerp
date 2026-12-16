export const menuGroups = [
  { name: 'System Settings', items: ['Roles', 'Users', 'Master Data'] },
  { name: 'App Settings', items: ['Department', 'Course', 'Degree', 'Year', 'Semester', 'Subjects', 'Staff Subject Allocation', 'Staff Sem Allocation'] },
  { name: 'Students', items: ['Add Student', 'Students', 'View Students'] },
  { name: 'Staff', items: ['Add Staff', 'Staffs'] },
  { name: 'Student Attendance', items: ['Attendance Entry', 'Attendance View', 'Attendance Monthly View'] },
  { name: 'Staff Attendance', items: ['Attendance Entry', 'Attendance View', 'Attendance Monthly View', 'Attendance to Biometric Record'] },
  { name: 'Activities', items: ['Assignment', 'Activity', 'Notes'] },
  { name: 'Club', items: ['Clubs', 'Club Attendance', 'Club Activity', 'Club Achievements'] },
  { name: 'Exams', items: ['Exams', 'Exam Schedule', 'Mark Entry', 'Mark Sheet'] },
  { name: 'Time Table', items: ['Period Timings', 'Time Table', 'View Time Table', 'Staff Time Table'] },
  { name: 'Semester Management', items: ['Semester Subject Allocation', 'Student Management'] },
  { name: 'Lab Records', items: ['Lab Content', 'Student Lab Allocation', 'Lab Printout'] },
  { name: 'Exam Cell', items: ['University Exams', 'Rooms', 'Room Allocation', 'Seating Print', 'Internal and External Allocation', 'Expense Calculation'] },
  { name: 'Student Portal', items: ['My Attendance', 'My Time Table', 'My Marksheet', 'My Exam Timetable', 'My Assignments', 'My Notes', 'My Clubs', 'My Club Activities', 'Notifications', 'Teacher Message'] },
  { name: 'Staff Portal', items: ['My Attendance', 'My Time Table', 'Assign Marks', 'Student Attendance', 'My Exam Timetable', 'Assign Assignments', 'Assign Notes', 'My Clubs', 'My Club Activities', 'Notifications', 'Student Message'] },
]

export const moduleNames = [
  'System Settings', 'App Settings', 'Students', 'Staff', 'Student Attendance',
  'Staff Attendance', 'Activities', 'Club', 'Exams', 'Time Table',
  'Semester Management', 'Lab Records', 'Exam Cell', 'Student Portal', 'Staff Portal',
]

export const initialOrganizations = [
  { id: 'org-1', code: 'ORG-001', name: 'Northstar Education Group', email: 'admin@northstar.edu', location: 'Chennai', country: 'India', state: 'Tamil Nadu', district: 'Chennai', mobileNo: '+91 98765 43210', contactPerson: 'Anita Rao', modules: ['System Settings', 'App Settings', 'Students', 'Staff', 'Time Table'], isActive: true, addressLine1: '42 College Road', addressLine2: '', pinCode: '600006', contactNo: '+91 98765 43210', gst: '', pan: '', msme: '', logo: '' },
]

export const initialColleges = [
  { id: 'college-1', code: 'CLG-001', name: 'Northstar College of Arts', email: 'office@northstar.edu', organizationId: 'org-1', location: 'Chennai', country: 'India', state: 'Tamil Nadu', district: 'Chennai', mobileNo: '+91 98765 43211', contactPerson: 'Ravi Kumar', modules: ['System Settings', 'App Settings', 'Students', 'Staff', 'Time Table'], isActive: true, addressLine1: '10 Marina Avenue', addressLine2: '', pinCode: '600004', contactNo: '+91 98765 43211', gst: '', pan: '', msme: '', logo: '', licenseValidFrom: '2025-06-01', licenseValidTo: '2027-05-31' },
]

export const initialPeriods = [
  { id: 'period-1', name: 'Period 1', fromTime: '09:00', toTime: '09:50' },
  { id: 'period-2', name: 'Period 2', fromTime: '09:50', toTime: '10:40' },
  { id: 'period-3', name: 'Period 3', fromTime: '11:00', toTime: '11:50' },
  { id: 'period-4', name: 'Period 4', fromTime: '11:50', toTime: '12:40' },
]

export const initialTimetable: import('./types').TimetableEntry[] = [
  { id: 'tt-1', academicYear: '2025-2026', className: 'I B.Sc Computer Science', section: 'A', day: 'Monday', periodId: 'period-1', subject: 'Mathematics', teacher: 'Meera Iyer' },
  { id: 'tt-2', academicYear: '2025-2026', className: 'I B.Sc Computer Science', section: 'A', day: 'Monday', periodId: 'period-2', subject: 'Computer Science', teacher: 'Arun Das' },
  { id: 'tt-3', academicYear: '2025-2026', className: 'I B.Sc Computer Science', section: 'A', day: 'Tuesday', periodId: 'period-1', subject: 'English', teacher: 'Meera Iyer' },
  { id: 'tt-4', academicYear: '2025-2026', className: 'I B.Sc Computer Science', section: 'A', day: 'Wednesday', periodId: 'period-2', subject: 'Mathematics', teacher: 'Meera Iyer' },
]
