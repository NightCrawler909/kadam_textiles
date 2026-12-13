-- Process committed business emails within the next minute.
select cron.alter_job(job_id := (select jobid from cron.job where jobname='kadam-email-outbox'), schedule := '* * * * *');

