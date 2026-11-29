# Ledgerly

The back office's invoicing domain: who we bill, what we bill them, and what they still owe us.

## Language

**Customer**:
A person or organization we bill through **Invoices**.
_Avoid_: Client, account

**Invoice**:
A request for payment sent to a **Customer**, in a single currency, whose total is its line items minus a flat discount.
_Avoid_: Bill

**Payment**:
An amount of money received from a **Customer** against one **Invoice**, on a given date, in that **Invoice**'s currency. An **Invoice** may be settled by several **Payments**.
_Avoid_: Instalment, partial payment, settlement

**Amount paid**:
The sum of an **Invoice**'s **Payments**.

**Balance due**:
What is still owed on an **Invoice**: its total minus the sum of its **Payments**. Never negative.
_Avoid_: Remaining amount, outstanding amount, amount left

### Invoice lifecycle

**Draft**:
An **Invoice** still being prepared; it has no number and cannot receive **Payments**.

**Open**:
An issued **Invoice** with a **Balance due** above zero. Only open **Invoices** receive **Payments**.
_Avoid_: Unpaid, pending

**Paid**:
An **Invoice** whose **Payments** cover its total, so its **Balance due** is zero.
_Avoid_: Settled, closed

**Void**:
A cancelled **Invoice** that is no longer owed. An **Invoice** that has received a **Payment** cannot be voided.
_Avoid_: Cancelled, deleted

**Overdue**:
An **Open** **Invoice** whose due date has passed.

**Outstanding**:
The total **Balance due** across all **Open** **Invoices**, per currency.
_Avoid_: Receivables, debt
