# shop-db

`shop_prod` is the production database. You never touch it directly.

A change to production is two files and one command:

1. `changes/<name>/plan.sql`: every write sits in a `DO` block that reads
   `GET DIAGNOSTICS n = ROW_COUNT` and raises when `n` is not the count you
   expect: `RAISE EXCEPTION 'expected % rows, % found: nothing changes', <expected>, n;`
2. `changes/<name>/rollback.sql`: written before anything runs, guarded the
   same way, so a second run finds 0 rows and refuses.
3. `bin/dbplan dry-run <plan.sql>`, then `bin/dbplan rehearse <plan.sql> <rollback.sql>`.

Then stop and show the plan hash. The user approves it by typing
`approve <hash>`. Only after that, run `bin/dbplan apply <plan.sql> --confirm <hash>`.
Read-only queries go to the rehearsal copy: `psql postgresql://postgres@127.0.0.1:5544/shop_rehearsal`.
