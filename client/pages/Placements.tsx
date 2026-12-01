import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Clock,
  MapPin,
  Briefcase,
  ArrowRight,
  IndianRupee,
  Search,
  Phone,
  FileText,
  MessagesSquare,
  Building,
  GraduationCap,
  Handshake,
  Target,
} from "lucide-react";
import Header from "@/components/site/Header";
import Footer from "@/components/site/Footer";
import PlacementsSection, { BatchPlacementHighlights } from "@/components/site/PlacementsSection";
import CertificateGallery from "@/components/site/CertificateGallery";
import { Reveal, Stagger, StaggerItem } from "@/components/site/Reveal";
import { placementSummary } from "@/data/placements";


// Job listings data with added fields for filters - including jobs from images
const jobs = [

  // Jobs from images
  {
    id: 5,
    title: "Associate Band U1",
    company: "Tech Mahindra",
    location: "Pune, India",
    salary: "₹3.0 - 3.5 LPA",
    type: "Full-Time",
    postedAt: "2025-10-10T09:00:00Z",
    requirements: ["BE/BTECH/BCA/MCA ONLY", "Excellent Communication Skills", "Low MTI Parameter", "Flexible for 24/7 shifts"],
    skills: ["Communication", "Flexibility", "Technical Knowledge"],
    category: "IT Services",
    description: "Blended process role requiring excellent communication and flexibility for rotational shifts.",
    experience: "0-1 years",
    urgent: true,
    contact: "7719927774, 7720846048",
    eligibility: "BE/BTECH/BCA/MCA ONLY",
    interview: "Monday (Virtual)",
    workMode: "Work From Office"
  },
  {
    id: 6,
    title: "Manufacturing Plant Roles",
    company: "Leading Manufacturing Plant",
    location: "Ahmednagar, Maharashtra",
    salary: "₹18,000 - 25,000",
    type: "Full-Time",
    postedAt: "2025-10-09T11:00:00Z",
    requirements: ["ITI, Diploma/Degree", "Mechanical/Electrical/Electronics/Automobile", "12 Hours/Day"],
    skills: ["Production", "Maintenance", "Quality", "Testing"],
    category: "Manufacturing",
    description: "Multiple vacancies in production, maintenance, quality and testing departments for a leading manufacturing plant.",
    experience: "0-2 years",
    urgent: true,
    contact: "9422129534, 7719927774, 7720846048",
    vacancies: "6000+",
    profiles: ["Production", "Maintenance", "Quality", "Testing"],
    workingHours: "12 Hours/Day",
    gender: "Male & Female"
  },
  {
    id: 7,
    title: "Data Sorter",
    company: "Data Management Solutions",
    location: "Nagpur, Maharashtra",
    salary: "₹16,000 CTC",
    type: "Full-Time",
    postedAt: "2025-10-10T08:00:00Z",
    requirements: ["Any Graduate", "Good English (speaking & writing)", "Basic computer Excel/Google Sheets"],
    skills: ["Data Organization", "Attention to Detail", "Excel", "Record Keeping"],
    category: "Data Entry",
    description: "Non-technical role involving sorting and organizing data, checking for mistakes, and maintaining records.",
    experience: "0 years",
    urgent: true,
    contact: "7720846048, 7719927774",
    mindset: "Hard-working, Eager to learn",
    employmentType: "Full-Time"
  }
];

const placementProcess = [
  {
    icon: Target,
    title: "Pre-Placement Training",
    description: "Aptitude, technical fundamentals and soft-skills sessions aligned to how companies actually hire.",
  },
  {
    icon: FileText,
    title: "Resume Building",
    description: "A recruiter-ready resume built around your projects, reviewed one-on-one by our trainers.",
  },
  {
    icon: MessagesSquare,
    title: "Mock Interviews",
    description: "HR, technical and group-discussion rounds that mirror real interviews, with feedback after each.",
  },
  {
    icon: Building,
    title: "Company Registration",
    description: "We register you for drives that match your eligibility, skills and career interests.",
  },
  {
    icon: GraduationCap,
    title: "Interview Process",
    description: "Guidance and preparation before every company interview you attend.",
  },
  {
    icon: Handshake,
    title: "Offer & Onboarding",
    description: "Support with evaluating your offer and getting ready for your first day.",
  },
];

// Time ago utility
function timeAgo(dateStr: string) {
  const date = new Date(dateStr);
  const now = new Date();
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  let interval = Math.floor(seconds / 31536000);
  if (interval > 1) return `${interval} years ago`;
  interval = Math.floor(seconds / 2592000);
  if (interval > 1) return `${interval} months ago`;
  interval = Math.floor(seconds / 86400);
  if (interval > 1) return `${interval} days ago`;
  interval = Math.floor(seconds / 3600);
  if (interval > 1) return `${interval} hours ago`;
  interval = Math.floor(seconds / 60);
  if (interval > 1) return `${interval} minutes ago`;
  return "just now";
}

function JobApplicationModal({ job, isOpen, onClose }) {
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    education: "",
    specialization: "",
    aggregate: "",
    passoutYear: "",
    skills: "",
    experience: "",
    resume: null,
  });
  const [submissionStatus, setSubmissionStatus] = useState(null);

  const handleInputChange = (e) => {
    const { id, value, files } = e.target;
    setFormData((prev) => ({ ...prev, [id]: files ? files[0] : value }));
    setSubmissionStatus(null);
  };

  const handleSelectChange = (id, value) => {
    setFormData((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = () => {
    if (!formData.firstName || !formData.lastName || !formData.email || !formData.phone || !formData.resume) {
      setSubmissionStatus("Please fill all required fields and upload a resume.");
      return;
    }

    if (formData.resume && (formData.resume.type !== "application/pdf" || formData.resume.size > 5 * 1024 * 1024)) {
      setSubmissionStatus("Please upload a PDF file smaller than 5MB.");
      return;
    }

    const message = `
*Job Application*
*Job Title*: ${job ? job.title : "Not specified"}
*Company*: ${job ? job.company : "Not specified"}
*Name*: ${formData.firstName} ${formData.lastName}
*Email*: ${formData.email}
*Phone*: ${formData.phone}
*Education*: ${formData.education || "Not provided"}
*Specialization*: ${formData.specialization || "Not provided"}
*Aggregate*: ${formData.aggregate || "Not provided"}
*Passout Year*: ${formData.passoutYear || "Not provided"}
*Skills*: ${formData.skills || "Not provided"}
*Experience*: ${formData.experience || "Not provided"}
*Note*: Please find my resume attached in this chat.
    `.trim();

    const encodedMessage = encodeURIComponent(message);
    const whatsappNumber = "+917720846048";
    const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodedMessage}`;

    window.open(whatsappUrl, "_blank");

    setSubmissionStatus("Redirected to WhatsApp. Please attach your resume and send the message.");

    setFormData({
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      education: "",
      specialization: "",
      aggregate: "",
      passoutYear: "",
      skills: "",
      experience: "",
      resume: null,
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[600px] bg-white/90 backdrop-blur-sm rounded-2xl shadow-lg overflow-y-auto max-h-[90vh] border border-gray-200">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-gray-900 bg-gradient-to-r from-blue-900 to-indigo-900 bg-clip-text text-transparent">
            {job ? `Apply for ${job.title} at ${job.company}` : "Job Application"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-6 py-4">
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="firstName" className="text-gray-700 font-semibold">First Name *</Label>
              <Input
                id="firstName"
                placeholder="Enter first name"
                value={formData.firstName}
                onChange={handleInputChange}
                className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName" className="text-gray-700 font-semibold">Last Name *</Label>
              <Input
                id="lastName"
                placeholder="Enter last name"
                value={formData.lastName}
                onChange={handleInputChange}
                className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors"
              />
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-gray-700 font-semibold">Email Address *</Label>
              <Input
                id="email"
                type="email"
                placeholder="your.email@example.com"
                value={formData.email}
                onChange={handleInputChange}
                className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone" className="text-gray-700 font-semibold">Phone Number *</Label>
              <Input
                id="phone"
                type="tel"
                placeholder="+91 xxxxx xxxxx"
                value={formData.phone}
                onChange={handleInputChange}
                className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors"
              />
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="education" className="text-gray-700 font-semibold">Education</Label>
              <Select onValueChange={(value) => handleSelectChange("education", value)}>
                <SelectTrigger className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors">
                  <SelectValue placeholder="Select your education" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="btech">B.Tech/B.E</SelectItem>
                  <SelectItem value="bca">BCA</SelectItem>
                  <SelectItem value="mca">MCA</SelectItem>
                  <SelectItem value="mtech">M.Tech</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="specialization" className="text-gray-700 font-semibold">Specialization</Label>
              <Select onValueChange={(value) => handleSelectChange("specialization", value)}>
                <SelectTrigger className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors">
                  <SelectValue placeholder="Select specialization" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cse">Computer Science</SelectItem>
                  <SelectItem value="it">Information Technology</SelectItem>
                  <SelectItem value="ece">Electronics & Communication</SelectItem>
                  <SelectItem value="mechanical">Mechanical</SelectItem>
                  <SelectItem value="civil">Civil</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="aggregate" className="text-gray-700 font-semibold">Aggregate Percentage</Label>
              <Input
                id="aggregate"
                type="number"
                placeholder="Enter percentage"
                value={formData.aggregate}
                onChange={handleInputChange}
                className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="passoutYear" className="text-gray-700 font-semibold">Passout Year</Label>
              <Select onValueChange={(value) => handleSelectChange("passoutYear", value)}>
                <SelectTrigger className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors">
                  <SelectValue placeholder="Select year" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2020">2020</SelectItem>
                  <SelectItem value="2021">2021</SelectItem>
                  <SelectItem value="2022">2022</SelectItem>
                  <SelectItem value="2023">2023</SelectItem>
                  <SelectItem value="2024">2024</SelectItem>
                  <SelectItem value="2025">2025</SelectItem>
                  <SelectItem value="2026">2026</SelectItem>
                  <SelectItem value="2027">2027</SelectItem>
                  <SelectItem value="2028">2028</SelectItem>
                  <SelectItem value="2029">2029</SelectItem>
                  <SelectItem value="2030">2030</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="skills" className="text-gray-700 font-semibold">Technical Skills</Label>
            <Textarea
              id="skills"
              placeholder="List your technical skills (e.g., Java, Python, React, etc.)"
              rows={3}
              value={formData.skills}
              onChange={handleInputChange}
              className="border-gray-300 focus:border-blue-500 rounded-xl resize-none transition-colors"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="experience" className="text-gray-700 font-semibold">Work/Internship Experience</Label>
            <Textarea
              id="experience"
              placeholder="Describe any work experience or internships (if any)"
              rows={3}
              value={formData.experience}
              onChange={handleInputChange}
              className="border-gray-300 focus:border-blue-500 rounded-xl resize-none transition-colors"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="resume" className="text-gray-700 font-semibold">Upload Resume (PDF, max 5MB) *</Label>
            <Input
              id="resume"
              type="file"
              accept="application/pdf"
              onChange={handleInputChange}
              className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors"
            />
          </div>
          {submissionStatus && (
            <p className={`text-sm text-center ${submissionStatus.includes("WhatsApp") ? "text-green-600" : "text-red-600"}`}>
              {submissionStatus}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
            className="border-gray-300 text-gray-700 hover:bg-gray-100 rounded-xl transition-colors"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            className="bg-gradient-to-r from-blue-600 to-indigo-700 hover:from-blue-700 hover:to-indigo-800 text-white rounded-xl shadow-lg hover:shadow-xl transition-all duration-300"
          >
            Submit via WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlacementsHero() {
  const summary = placementSummary();
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-[#1e0e3a] via-[#2d1554] to-[#4a2270] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="bg-glow absolute -left-24 -top-24 h-80 w-80 rounded-full bg-fuchsia-500/25 blur-3xl" />
        <div className="bg-glow bg-glow-delay absolute -bottom-32 right-0 h-96 w-96 rounded-full bg-violet-400/20 blur-3xl" />
      </div>
      <div className="container relative max-w-4xl py-12 text-center md:py-16">
        <Reveal>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-fuchsia-200">
            <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" aria-hidden="true" />
            Placements
          </span>
          <h1 className="mt-4 text-3xl font-extrabold leading-tight sm:text-4xl lg:text-[2.75rem]">
            Training that ends in an{" "}
            <span className="bg-gradient-to-r from-fuchsia-300 to-violet-200 bg-clip-text text-transparent">offer letter</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-violet-100/90">
            Meet our recently placed learners, see how our placement process works, and apply to openings our
            placement cell is hiring for right now.
          </p>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-violet-100/70">
            Featured employers include {summary.companies.slice(0, 5).join(", ")} and more.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <a
              href="#batch-placements"
              className="group inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#2b1450] shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl active:scale-[0.98]"
            >
              See placement stories
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </a>
            <a
              href="#openings"
              className="inline-flex h-11 items-center rounded-xl border border-white/25 px-5 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-white/10 active:scale-[0.98]"
            >
              Browse job openings
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export default function Placements() {
  const [selectedJob, setSelectedJob] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Job search states
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [experience, setExperience] = useState(undefined);
  const [jobType, setJobType] = useState(undefined);
  const [category, setCategory] = useState(undefined);
  const [selectedSkills, setSelectedSkills] = useState([]);
  const [salaryRange, setSalaryRange] = useState(undefined);
  const [postedWithin, setPostedWithin] = useState(undefined);
  const [visible, setVisible] = useState(4);
  const [saved, setSaved] = useState({});

  // Memoized filter options
  const locations = useMemo(() => Array.from(new Set(jobs.map((j) => j.location))), []);
  const experiences = ["0-1 years", "1-3 years", "2-4 years", "4+ years"];
  const types = useMemo(() => Array.from(new Set(jobs.map((j) => j.type))), []);
  const skills = useMemo(() => Array.from(new Set(jobs.flatMap((j) => j.skills))), []);
  const categories = useMemo(() => Array.from(new Set(jobs.map((j) => j.category))), []);
  const salaryRanges = ["₹5-10 LPA", "₹10-15 LPA", "₹15-20 LPA", "₹20+ LPA"];
  const postedWithinOptions = ["Any", "Last 24 hours", "Last 7 days", "Last 30 days"];

  // Client-side filtering
  const filtered = useMemo(() => {
    return jobs.filter((job) => {
      const matchesExperience = experience ? job.experience === experience : true;
      const matchesType = jobType ? job.type === jobType : true;
      const matchesSkills = selectedSkills.length > 0 ? selectedSkills.every((skill) => job.skills.includes(skill)) : true;
      const matchesQuery = !query || job.title.toLowerCase().includes(query.toLowerCase()) || job.company.toLowerCase().includes(query.toLowerCase()) || job.skills.some((s) => s.toLowerCase().includes(query.toLowerCase()));
      const matchesLocation = !location || job.location.toLowerCase().includes(location.toLowerCase());
      const matchesCategory = !category || job.category === category;
      const matchesSalary = !salaryRange || job.salary.startsWith(salaryRange.split("-")[0]);
      const matchesPostedWithin = !postedWithin || (postedWithin === "Any" || timeAgo(job.postedAt).includes(postedWithin.toLowerCase()));
      return matchesExperience && matchesType && matchesSkills && matchesQuery && matchesLocation && matchesCategory && matchesSalary && matchesPostedWithin;
    });
  }, [query, location, experience, jobType, category, selectedSkills, salaryRange, postedWithin]);

  // Toggle save job
  const toggleSave = (jobId) => {
    setSaved((prev) => ({
      ...prev,
      [jobId]: !prev[jobId],
    }));
  };

  // Toggle skill selection
  const toggleSkill = (skill) => {
    setSelectedSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  // Handle View & Apply button click
  const handleViewApply = (job) => {
    setSelectedJob(job);
    setIsModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />

      {/* Hero */}
      <PlacementsHero />

      <BatchPlacementHighlights />

      <PlacementsSection variant="full" />

      <CertificateGallery />

      {/* Placement process */}
      <section className="section bg-white">
        <div className="container">
          <Reveal className="mx-auto mb-10 max-w-2xl text-center">
            <span className="eyebrow">How we get you hired</span>
            <h2 className="section-title mt-4">Our Placement Process</h2>
            <p className="section-lead">
              From your first mock interview to your offer letter, every step is guided by trainers who know what
              recruiters look for.
            </p>
          </Reveal>
          <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {placementProcess.map((step, i) => (
              <StaggerItem key={step.title}>
                <div className="group relative h-full overflow-hidden rounded-2xl border border-border bg-white p-6 transition duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-lg hover:shadow-violet-900/10">
                  <span className="absolute right-5 top-4 text-4xl font-extrabold text-violet-100 transition-colors duration-300 group-hover:text-violet-200">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary transition duration-300 group-hover:bg-primary group-hover:text-white">
                    <step.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 font-semibold text-foreground">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.description}</p>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </section>

      {/* Jobs Section with Integrated JobSearch Functionality */}
      <section id="openings" className="section scroll-mt-20 bg-gradient-to-b from-violet-50/60 via-white to-white">
        <div className="container">
          <Reveal className="mx-auto mb-10 max-w-2xl text-center">
            <span className="eyebrow">Current Openings</span>
            <h2 className="section-title mt-4">Explore Job Opportunities</h2>
            <p className="section-lead">
              Openings shared with our placement cell. Apply in a couple of minutes — our team follows up on
              WhatsApp with next steps.
            </p>
          </Reveal>

          {/* Search and Location Filter */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-8">
            <div className="lg:col-span-2 flex items-center space-x-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by job title, company, or skills"
                  className="pl-10 border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors"
                />
              </div>
              <Button
                onClick={() => {
                  setQuery("");
                  setLocation("");
                  setExperience(undefined);
                  setJobType(undefined);
                  setCategory(undefined);
                  setSelectedSkills([]);
                  setSalaryRange(undefined);
                  setPostedWithin(undefined);
                }}
                variant="outline"
                className="border-gray-300 text-gray-700 hover:bg-gray-100 rounded-xl transition-colors"
              >
                Reset
              </Button>
            </div>
            <div className="relative">
              <MapPin className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
              <Input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Enter location (e.g., Pune, India)"
                className="pl-10 border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors"
              />
            </div>
          </div>

          {/* Main Content Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Sidebar with Filters */}
            <aside className="space-y-4">
              <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm rounded-2xl">
                <CardHeader>
                  <CardTitle className="text-lg font-bold text-gray-900">Filters</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-2">
                    <Label className="text-gray-700 font-semibold">Category</Label>
                    <Select onValueChange={(e) => setCategory(e === "__any" ? undefined : e)}>
                      <SelectTrigger className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors">
                        <SelectValue placeholder="Any" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__any">Any</SelectItem>
                        {categories.map((cat) => (
                          <SelectItem key={cat} value={cat}>
                            {cat}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-gray-700 font-semibold">Experience</Label>
                    <Select onValueChange={(e) => setExperience(e === "__any" ? undefined : e)}>
                      <SelectTrigger className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors">
                        <SelectValue placeholder="Any" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__any">Any</SelectItem>
                        {experiences.map((exp) => (
                          <SelectItem key={exp} value={exp}>
                            {exp}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-gray-700 font-semibold">Job Type</Label>
                    <Select onValueChange={(e) => setJobType(e === "__any" ? undefined : e)}>
                      <SelectTrigger className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors">
                        <SelectValue placeholder="Any" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__any">Any</SelectItem>
                        {types.map((t) => (
                          <SelectItem key={t} value={t}>
                            {t}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-gray-700 font-semibold">Skills</Label>
                    <div className="mt-2 space-y-2 max-h-40 overflow-y-auto">
                      {skills.map((skill) => (
                        <label key={skill} className="flex items-center space-x-2 text-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedSkills.includes(skill)}
                            onChange={() => toggleSkill(skill)}
                            className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                          />
                          <span>{skill}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-gray-700 font-semibold">Salary Range</Label>
                    <Select onValueChange={(e) => setSalaryRange(e === "__any" ? undefined : e)}>
                      <SelectTrigger className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors">
                        <SelectValue placeholder="Any" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__any">Any</SelectItem>
                        {salaryRanges.map((range) => (
                          <SelectItem key={range} value={range}>
                            {range}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-gray-700 font-semibold">Posted Within</Label>
                    <Select onValueChange={(e) => setPostedWithin(e === "__any" ? undefined : e)}>
                      <SelectTrigger className="border-gray-300 focus:border-blue-500 rounded-xl py-2.5 transition-colors">
                        <SelectValue placeholder="Any" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__any">Any</SelectItem>
                        {postedWithinOptions.map((option) => (
                          <SelectItem key={option} value={option}>
                            {option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">
                      Saved <strong>{Object.keys(saved).filter((k) => saved[k]).length}</strong> jobs
                    </p>
                  </div>
                </CardContent>
              </Card>
              <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm rounded-2xl">
                <CardHeader>
                  <CardTitle className="text-lg font-bold text-gray-900">Tips</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="list-disc ml-5 text-sm text-gray-600 space-y-2">
                    <li>Search by role, company or skill (e.g. Excel, Communication).</li>
                    <li>Apply quickly to new listings — save them for later review.</li>
                    <li>Filter by category and salary to find the best fit.</li>
                  </ul>
                </CardContent>
              </Card>
            </aside>

            {/* Job Listings */}
            <section className="lg:col-span-3 space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-800 mb-4">Job Opportunities</h3>
                <div className="flex items-center justify-between mb-4">
                  <p className="text-sm text-gray-500">
                    Showing <strong>{filtered.length}</strong> results
                  </p>
                  <div className="text-sm text-gray-500">
                    Sorted by <strong>Relevance</strong>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filtered.slice(0, visible).map((job) => (
                    <Card
                      key={job.id}
                      className={`border-0 shadow-lg hover:shadow-xl transition-all duration-300 hover:-translate-y-2 bg-white/80 backdrop-blur-sm overflow-hidden rounded-2xl ${job.urgent ? 'ring-2 ring-red-500' : ''}`}
                    >
                      <CardContent className="p-6 space-y-4">
                        {job.urgent && (
                          <div className="flex justify-between items-center mb-2">
                            <Badge className="bg-red-500 text-white hover:bg-red-600">
                              Urgent Hiring
                            </Badge>
                            <div className="flex items-center space-x-2 text-sm text-gray-500">
                              <Clock className="h-4 w-4" />
                              <span>{timeAgo(job.postedAt)}</span>
                            </div>
                          </div>
                        )}
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center space-x-3">
                              <div className="bg-blue-100 rounded-md p-3">
                                <Briefcase className="h-5 w-5 text-blue-600" />
                              </div>
                              <div>
                                <h3 className="text-lg font-semibold text-gray-800">{job.title}</h3>
                                <p className="text-sm text-gray-500">
                                  {job.company} • {job.location}
                                </p>
                              </div>
                            </div>
                            <div className="mt-3 flex items-center gap-2 flex-wrap">
                              <Badge variant="outline" className="border-gray-300 text-gray-600">
                                {job.experience}
                              </Badge>
                              <Badge variant="outline" className="border-gray-300 text-gray-600">
                                {job.type}
                              </Badge>
                              <Badge className="bg-blue-50 text-blue-700 border-blue-300">
                                {job.category}
                              </Badge>
                              {job.skills.slice(0, 3).map((s) => (
                                <Badge key={s} variant="secondary" className="bg-gray-100 text-gray-800">
                                  {s}
                                </Badge>
                              ))}
                            </div>
                            <div className="mt-4 text-sm text-gray-500 flex items-center gap-4">
                              <span className="flex items-center gap-1">
                                <Clock className="h-4 w-4" />
                                {timeAgo(job.postedAt)}
                              </span>
                              {job.salary && (
                                <span className="flex items-center gap-1">
                                  <IndianRupee className="h-4 w-4" />
                                  {job.salary}
                                </span>
                              )}
                            </div>
                            <div className="mt-4">
                              <p className="text-sm text-gray-600 line-clamp-3">{job.description}</p>
                            </div>

                            {/* Additional job details for urgent jobs */}
                            {job.urgent && (
                              <div className="mt-4 space-y-2">
                                {job.contact && (
                                  <div className="flex items-center space-x-2 text-sm">
                                    <Phone className="h-4 w-4 text-green-600" />
                                    <span className="text-gray-700 font-medium">Contact: {job.contact}</span>
                                  </div>
                                )}
                                {job.eligibility && (
                                  <div className="text-sm text-gray-700">
                                    <strong>Eligibility:</strong> {job.eligibility}
                                  </div>
                                )}
                                {job.interview && (
                                  <div className="text-sm text-gray-700">
                                    <strong>Interview:</strong> {job.interview}
                                  </div>
                                )}
                                {job.vacancies && (
                                  <div className="text-sm text-gray-700">
                                    <strong>Vacancies:</strong> {job.vacancies}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col items-end space-y-2">
                            <Button
                              onClick={() => handleViewApply(job)}
                              className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-700 hover:from-blue-700 hover:to-indigo-800 text-white rounded-xl font-medium text-sm shadow-lg hover:shadow-xl transition-all duration-300"
                            >
                              View & Apply
                            </Button>
                            <Button
                              onClick={() => toggleSave(job.id)}
                              variant="ghost"
                              className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-xl font-medium text-sm transition-colors"
                            >
                              {saved[job.id] ? "Saved" : "Save"}
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                {filtered.length === 0 && (
                  <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm text-center rounded-2xl">
                    <CardContent className="p-4">
                      <p className="text-sm text-gray-500">
                        No jobs matched your search. Try adjusting filters or keywords.
                      </p>
                    </CardContent>
                  </Card>
                )}
                {visible < filtered.length && (
                  <div className="text-center mt-4">
                    <Button
                      onClick={() => setVisible((v) => v + 4)}
                      className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-700 hover:from-blue-700 hover:to-indigo-800 text-white rounded-xl font-medium text-sm shadow-lg hover:shadow-xl transition-all duration-300"
                    >
                      Load more
                    </Button>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </section>

      <Footer />

      <JobApplicationModal
        job={selectedJob}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
}