ALTER TABLE "tasks"
ADD CONSTRAINT "tasks_version_check"
CHECK ("version" >= 1);