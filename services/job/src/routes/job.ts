import express from "express";
import { createCompany, createJob, deleteCompany, getAllActiveJobs, getAllApplicationsForJob, getAllCompanies, getCompanyDetails, getJobById, updateApplicationStatus, updateJob } from "../controller/job";
import uploadFile from "../middleware/multer";
import { isAuth } from "../middleware/auth";

const router = express.Router();

router.post("/company/new",isAuth,uploadFile,createCompany)
router.delete("/company/:companyId",isAuth,deleteCompany)
router.post("/new",isAuth,createJob)
router.put("/update/:jobId",isAuth,updateJob)
router.get("/company/all",isAuth,getAllCompanies)
router.get("/company/:id",getCompanyDetails)
router.get("/all",getAllActiveJobs);
router.get("/:jobId",getJobById);
router.get("/application/:jobId",isAuth,getAllApplicationsForJob)
router.put("/application/update/:id",isAuth,updateApplicationStatus)

export default router;