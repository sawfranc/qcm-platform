import apiClient from "./client";

export const getFollows = () => apiClient.get("/follows");
export const saveFollows = ({ domainIds, themeIds }) => apiClient.put("/follows", { domainIds, themeIds });
export const getDailyQuestion = () => apiClient.get("/daily-question");
export const answerDailyQuestion = (selectedOptionId) => apiClient.post("/daily-question/answer", { selectedOptionId });
