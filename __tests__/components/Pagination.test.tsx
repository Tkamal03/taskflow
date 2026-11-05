// __tests__/components/Pagination.test.tsx
// Tests for the Pagination component

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Pagination from "@/app/components/Dashboard/Pagination";

describe("Pagination", () => {

    // Test 1 — renders nothing when only 1 page
    it("renders nothing when totalPages is 1", () => {
        render(
            <Pagination
                currentPage={1}
                totalPages={1}
                totalTasks={5}
                onPageChange={jest.fn()}
            // 👆 jest.fn() = fake function — we don't care about clicks here
            />
        );

        // queryByText returns null if not found (getByText would throw)
        // We expect the Previous button to NOT exist
        expect(screen.queryByText("← Previous")).not.toBeInTheDocument();
    });

    // Test 2 — shows correct page info text
    it("shows correct page number text", () => {
        render(
            <Pagination
                currentPage={2}
                totalPages={5}
                totalTasks={50}
                onPageChange={jest.fn()}
            />
        );

        // Check the "Page X of Y" text is visible
        expect(screen.getByText("Page 2 of 5")).toBeInTheDocument();

        // Check total tasks text
        expect(screen.getByText("50 total tasks")).toBeInTheDocument();
    });

    // Test 3 — Previous button is disabled on page 1
    it("disables Previous button on first page", () => {
        render(
            <Pagination
                currentPage={1}
                totalPages={3}
                totalTasks={30}
                onPageChange={jest.fn()}
            />
        );

        // getByRole("button") finds a <button> element
        // { name: "← Previous" } matches by button text
        const previousButton = screen.getByRole("button", { name: "← Previous" });
        expect(previousButton).toBeDisabled();
    });

    // Test 4 — Next button is disabled on last page
    it("disables Next button on last page", () => {
        render(
            <Pagination
                currentPage={3}
                totalPages={3}
                totalTasks={30}
                onPageChange={jest.fn()}
            />
        );

        const nextButton = screen.getByRole("button", { name: "Next →" });
        expect(nextButton).toBeDisabled();
    });

    // Test 5 — clicking Next calls onPageChange with next page number
    it("calls onPageChange with next page when Next is clicked", async () => {
        // jest.fn() creates a fake function that records every call
        const mockOnPageChange = jest.fn();

        render(
            <Pagination
                currentPage={2}
                totalPages={5}
                totalTasks={50}
                onPageChange={mockOnPageChange}
            />
        );

        // userEvent simulates a real user click (more realistic than fireEvent)
        await userEvent.click(screen.getByRole("button", { name: "Next →" }));

        // Check that our fake function was called once with value 3 (2 + 1)
        expect(mockOnPageChange).toHaveBeenCalledTimes(1);
        expect(mockOnPageChange).toHaveBeenCalledWith(3);
    });

});