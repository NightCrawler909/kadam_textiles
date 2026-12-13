import { createContext, useContext } from "react";
export interface UserProfile {
  id: string;
  employee_name: string;
  role: "admin" | "employee";
  active: boolean;
}
export const UserContext = createContext<UserProfile | null>(null);
export const useUser = () => useContext(UserContext);
