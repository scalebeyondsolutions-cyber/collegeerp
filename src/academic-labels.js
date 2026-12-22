export function courseLabel(row) {
  const courseName = row?.name || row?.course_name || "";
  const departmentName = row?.department_name || row?.departmentName || row?.course_department_name || "";
  return departmentName ? `${courseName} - ${departmentName}` : courseName;
}
